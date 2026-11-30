import mongoose from "mongoose";

import Chama from "../../models/Chama.js";
import ChamaMembership from "../../models/ChamaMembership.js";
import ContributionGroup from "../../models/ContributionGroup.js";
import ContributionGroupMember from "../../models/ContributionGroupMember.js";
import Meeting from "./Meeting.model.js";
import { notifyWorkspace, formatEventDate } from "../../services/workspaceNotify.js";
import AppError from "../../utils/AppError.js";

function toMeetingDTO(meeting, userId) {
  const rsvps = Array.isArray(meeting.rsvps) ? meeting.rsvps : [];
  const going = rsvps.filter((r) => r.status === 'going').length;
  const notGoing = rsvps.filter((r) => r.status === 'not_going').length;
  const mine = userId
    ? rsvps.find((r) => String(r.user_id?._id || r.user_id) === String(userId))
    : null;
  return {
    id: meeting._id,
    title: meeting.title,
    startsAt: meeting.starts_at,
    link: meeting.link,
    createdAt: meeting.createdAt,
    createdBy: meeting.created_by?._id || meeting.created_by,
    createdByName: meeting.created_by?.name || null,
    going,
    notGoing,
    myRsvp: mine?.status || null,
  };
}

async function getWorkspaceContext(workspaceId, userId) {
  if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("Invalid workspace ID", 400);
  }

  if (await Chama.exists({ _id: workspaceId })) {
    const membership = await ChamaMembership.findOne({
      chama_id: workspaceId,
      user_id: userId,
      status: "active",
    }).select("role");
    if (!membership) throw new AppError("You are not an active member of this workspace", 403);
    return { workspaceType: "Chama", canManage: ["treasurer", "chairperson", "secretary"].includes(membership.role) };
  }

  if (await ContributionGroup.exists({ _id: workspaceId })) {
    const membership = await ContributionGroupMember.findOne({
      contribution_group_id: workspaceId,
      user_id: userId,
      status: "active",
    }).select("role");
    if (!membership) throw new AppError("You are not an active member of this workspace", 403);
    return {
      workspaceType: "ContributionGroup",
      canManage: ["organizer", "co_organizer"].includes(membership.role),
    };
  }

  throw new AppError("Workspace not found", 404);
}

export async function listMeetings(req, res, next) {
  try {
    const { workspaceId } = req.params;
    await getWorkspaceContext(workspaceId, req.user._id);
    const meetings = await Meeting.find({ workspace_id: workspaceId, cancelled_at: null })
      .sort({ starts_at: 1 })
      .populate("created_by", "name");
    res.json({ success: true, data: { meetings: meetings.map((m) => toMeetingDTO(m, req.user._id)) } });
  } catch (error) {
    next(error);
  }
}

export async function getMeeting(req, res, next) {
  try {
    const { workspaceId, meetingId } = req.params;
    await getWorkspaceContext(workspaceId, req.user._id);
    if (!mongoose.Types.ObjectId.isValid(meetingId)) throw new AppError("Invalid meeting ID", 400);
    const meeting = await Meeting.findOne({
      _id: meetingId,
      workspace_id: workspaceId,
      cancelled_at: null,
    }).populate("created_by", "name");
    if (!meeting) throw new AppError("Meeting not found", 404);
    res.json({ success: true, data: { meeting: toMeetingDTO(meeting, req.user._id) } });
  } catch (error) {
    next(error);
  }
}

export async function rsvpMeeting(req, res, next) {
  try {
    const { workspaceId, meetingId } = req.params;
    await getWorkspaceContext(workspaceId, req.user._id);
    if (!mongoose.Types.ObjectId.isValid(meetingId)) throw new AppError("Invalid meeting ID", 400);
    const { status } = req.body || {};
    if (!["going", "not_going"].includes(status)) {
      throw new AppError("RSVP status must be 'going' or 'not_going'", 400);
    }
    const meeting = await Meeting.findOne({
      _id: meetingId,
      workspace_id: workspaceId,
      cancelled_at: null,
    });
    if (!meeting) throw new AppError("Meeting not found", 404);

    const existing = meeting.rsvps.findIndex(
      (r) => String(r.user_id) === String(req.user._id)
    );
    const entry = { user_id: req.user._id, status, updated_at: new Date() };
    if (existing >= 0) meeting.rsvps[existing] = entry;
    else meeting.rsvps.push(entry);
    await meeting.save();

    res.json({ success: true, data: { meeting: toMeetingDTO(meeting, req.user._id) } });
  } catch (error) {
    next(error);
  }
}

export async function createMeeting(req, res, next) {
  try {
    const { workspaceId } = req.params;
    const context = await getWorkspaceContext(workspaceId, req.user._id);
    if (!context.canManage) throw new AppError("Only workspace managers can schedule meetings", 403);

    const { title, startsAt, link } = req.body || {};
    if (typeof title !== "string" || title.trim().length < 2) {
      throw new AppError("A meeting title of at least 2 characters is required", 400);
    }
    const startsAtDate = new Date(startsAt);
    if (!startsAt || Number.isNaN(startsAtDate.getTime())) {
      throw new AppError("A valid meeting date and time is required", 400);
    }
    if (link && !/^https?:\/\//i.test(link)) {
      throw new AppError("Meeting link must begin with http:// or https://", 400);
    }

    const meeting = await Meeting.create({
      workspace_id: workspaceId,
      workspace_type: context.workspaceType,
      title: title.trim(),
      starts_at: startsAtDate,
      link: link?.trim() || null,
      created_by: req.user._id,
    });
    notifyWorkspace(context.workspaceType, workspaceId, "MEETING_SCHEDULED", {
      title: "Meeting scheduled",
      message: `${meeting.title} - ${formatEventDate(meeting.starts_at)}${meeting.link ? ". Join link is in the app." : "."}`,
      meetingDate: formatEventDate(meeting.starts_at),
      entityType: "Meeting",
      entityId: meeting._id,
    });
    res.status(201).json({ success: true, data: { meeting: toMeetingDTO(meeting) } });
  } catch (error) {
    next(error);
  }
}

export async function cancelMeeting(req, res, next) {
  try {
    const { workspaceId, meetingId } = req.params;
    const context = await getWorkspaceContext(workspaceId, req.user._id);
    if (!context.canManage) throw new AppError("Only workspace managers can cancel meetings", 403);
    if (!mongoose.Types.ObjectId.isValid(meetingId)) throw new AppError("Invalid meeting ID", 400);

    const meeting = await Meeting.findOneAndUpdate(
      { _id: meetingId, workspace_id: workspaceId, cancelled_at: null },
      { cancelled_at: new Date() },
      { returnDocument: 'after' }
    );
    if (!meeting) throw new AppError("Meeting not found", 404);
    notifyWorkspace(context.workspaceType, workspaceId, "MEETING_CANCELLED", {
      message: `${meeting.title} (${formatEventDate(meeting.starts_at)}) has been cancelled.`,
      entityType: "Meeting",
      entityId: meeting._id,
    });
    res.json({ success: true, data: { meeting: toMeetingDTO(meeting, req.user._id) } });
  } catch (error) {
    next(error);
  }
}
