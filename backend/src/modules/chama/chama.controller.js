import {
  createChama,
  getChamaById,
  getChamaMembers,
  updateChama,
  deleteChama,
  verifyTreasurerUser,
  getPublicChamas,
  joinWithCode,
  requestToJoinPublicChama
} from './chama.service.js';
import PaymentIntent from '../../models/PaymentIntent.js';
import { getMgrOverview, initiateSavingsDeposit, markMgrObligationPaid, reconcileSavingsIntent, recordMgrReminder, upsertMgrSettings } from './chamaFinance.service.js';
import { verifyMemberWalletPin } from '../finance/memberWallet.service.js';
import { registerAssetAtCreation } from '../chamaAssets/index.js';
import { listPublicChamaProfiles } from './publicProfiles.service.js';

export const listPublicChamaProfilesController = async (req, res, next) => {
  try {
    const profiles = await listPublicChamaProfiles({ search: req.query.search, limit: req.query.limit });
    return res.status(200).json({ success: true, data: { profiles } });
  } catch (error) {
    next(error);
  }
};

export const getPublicChamasController = async (req, res, next) => {
  try {
    const chamas = await getPublicChamas({
      organizationFamily: req.query.organizationFamily,
      organizationType: req.query.organizationType,
    });
    return res.status(200).json({
      success: true,
      data: { chamas },
    });
  } catch (error) {
    next(error);
  }
};

export const joinWithCodeController = async (req, res, next) => {
  try {
    const { joinCode } = req.body;
    const membership = await joinWithCode(req.user._id, joinCode);
    
    return res.status(201).json({
      success: true,
      message: 'Join request submitted successfully',
      data: { membership },
    });
  } catch (error) {
    next(error);
  }
};

// One-click "Request to Join" from the public directory — no
// join_code or invite link needed, since the Chama is already
// publicly discoverable. Creates a pending membership for the
// Treasurer/Chairperson to approve or reject.
export const requestToJoinPublicChamaController = async (req, res, next) => {
  try {
    const { chamaId } = req.params;
    const membership = await requestToJoinPublicChama(req.user._id, chamaId);

    return res.status(201).json({
      success: true,
      message: 'Join request submitted successfully',
      data: { membership },
    });
  } catch (error) {
    next(error);
  }
};

export const verifyTreasurerController = async (req, res, next) => {
  try {
    const query = req.query.query || req.query.phone || req.query.email;
    const actorUserId = req.user._id;

    const user = await verifyTreasurerUser(query, actorUserId);
    return res.status(200).json({
      success: true,
      message: 'Treasurer user verified successfully',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

export const createChamaController = async (
  req,
  res,
  next
) => {

  try {

    // ----------------------------------------
    // 1. Get authenticated User ID
    // ----------------------------------------

    const userId =
      req.user._id;


    // ----------------------------------------
    // 2. Get request body
    // ----------------------------------------

    const {
      name,
      monthlySavings,
      visibility,
      chamaType,
      preset,
      chairpersonInput,
      chairpersonName,
      chairpersonPhone,
      chairpersonEmail,
      chairpersonUserId,
      treasurerPhone,
      treasurerEmail,
      treasurerUserId,
      treasurerInput,
      secretaryUserId,
      secretaryInput,
      committeeUserIds,
      committeeInputs,
      patronUserId,
      patronInput,
      workspaceModules,
      organizationFamily,
      organizationType,
      registration,
      // Optional: "Does this chama already own a business or property?"
      // step in the creation wizard. Skippable — most chamas don't have
      // one yet, and the dashboard simply omits the Assets & Income panel
      // when none exists (see chamaAsset.routes.js for how one gets added
      // later, via a treasurer/chairperson-approved request instead).
      initialAsset,
    } = req.body;


    // ----------------------------------------
    // 3. Create Chama
    // ----------------------------------------

    const { chama, presetSummary } =
      await createChama({
        name,
        monthlySavings,
        visibility,
        chamaType,
        preset,
        userId,
        chairpersonInput,
        chairpersonName,
        chairpersonPhone,
        chairpersonEmail,
        chairpersonUserId,
        treasurerPhone,
        treasurerEmail,
        treasurerUserId,
        treasurerInput,
        secretaryUserId,
        secretaryInput,
        committeeUserIds,
        committeeInputs,
        patronUserId,
        patronInput,
        workspaceModules,
        organizationFamily,
        organizationType,
        registration,
      });


    // ----------------------------------------
    // 3b. Optional: register a business/property the
    //     chama already owns, entered right in the
    //     creation wizard. Founding members creating
    //     the chama around it counts as their approval,
    //     so this goes straight to 'active' — no separate
    //     sign-off step (contrast with registerAssetAtCreation's
    //     sibling, requestAsset(), used for one acquired later).
    // ----------------------------------------

    let registeredAsset = null;
    if (initialAsset && initialAsset.asset_type && initialAsset.name) {
      registeredAsset = await registerAssetAtCreation(chama._id, userId, initialAsset);
    }


    // ----------------------------------------
    // 4. Send response
    // ----------------------------------------

    return res.status(201).json({

      success: true,

      message:
        'Chama created successfully',

      data: {
        chama,
        presetSummary,
        asset: registeredAsset
      }

    });

  } catch (error) {

    next(error);

  }

};



// ========================================
// GET CHAMA MEMBERS
// ========================================
//
// GET /api/chamas/:id/members
//
// Requires:
// - Authentication
// - Active Chama membership
//
// Returns:
// - Active Chama memberships
// - User details
// - Chama role
// - Membership status
// - Payout position
//
// ========================================

export const getChamaMembersController = async (
  req,
  res,
  next
) => {

  try {

    // ----------------------------------------
    // 1. Get Chama ID
    // ----------------------------------------

    const {
      id: chamaId
    } = req.params;


    // ----------------------------------------
    // 2. Get Chama members
    // ----------------------------------------

    const memberships =
      await getChamaMembers(
        chamaId,
        {
          // Contact details belong on the restricted leadership surface.
          // The public member directory needs names and avatars only.
          includeContact: ['chairperson', 'treasurer', 'secretary'].includes(
            String(req.membership?.role || '').toLowerCase()
          ),
        }
      );


    // ----------------------------------------
    // 3. Send response
    // ----------------------------------------

    return res.status(200).json({

      success: true,

      data: {
        members: memberships
      }

    });

  } catch (error) {

    next(error);

  }

};



// ========================================
// GET CHAMA BY ID
// ========================================
//
// GET /api/chamas/:id
//
// Requires:
// - Authentication
// - Active Chama membership
//
// ========================================

export const getChamaController = async (
  req,
  res,
  next
) => {

  try {

    // ----------------------------------------
    // 1. Get Chama ID
    // ----------------------------------------

    const {
      id: chamaId
    } = req.params;


    // ----------------------------------------
    // 2. Get authenticated User ID
    // ----------------------------------------

    const userId =
      req.user._id;


    // ----------------------------------------
    // 3. Get Chama
    // ----------------------------------------

    const chama =
      await getChamaById(
        chamaId,
        userId
      );


    // ----------------------------------------
    // 4. Send response
    // ----------------------------------------

    return res.status(200).json({

      success: true,

      data: {
        chama
      }

    });

  } catch (error) {

    next(error);

  }

};



// ========================================
// UPDATE CHAMA
// ========================================
//
// PATCH /api/chamas/:id
//
// Requires:
// - Authentication
// - Active Chama membership
// - Treasurer role
//
// Allowed fields:
// - name
// - monthly_savings
//
// ========================================

export const updateChamaController = async (
  req,
  res,
  next
) => {

  try {

    // ----------------------------------------
    // 1. Get Chama ID
    // ----------------------------------------

    const {
      id: chamaId
    } = req.params;


    // ----------------------------------------
    // 2. Get authenticated User ID
    // ----------------------------------------

    const userId =
      req.user._id;


    // ----------------------------------------
    // 3. Update Chama
    // ----------------------------------------

    const chama =
      await updateChama(
        chamaId,
        userId,
        req.body
      );


    // ----------------------------------------
    // 4. Send response
    // ----------------------------------------

    return res.status(200).json({

      success: true,

      message:
        'Chama updated successfully',

      data: {
        chama
      }

    });

  } catch (error) {

    next(error);

  }

};



// ========================================
// DELETE CHAMA
// ========================================
//
// DELETE /api/chamas/:id
//
// Requires:
// - Authentication
// - Active Chama membership
// - Treasurer role
//
// Deletes:
// - Chama
// - All ChamaMembership records
//
// ========================================

export const deleteChamaController = async (
  req,
  res,
  next
) => {

  try {

    // ----------------------------------------
    // 1. Get Chama ID
    // ----------------------------------------

    const {
      id: chamaId
    } = req.params;


    // ----------------------------------------
    // 2. Get authenticated User ID
    // ----------------------------------------

    const userId =
      req.user._id;


    // ----------------------------------------
    // 3. Delete Chama
    // ----------------------------------------

    await deleteChama(
      chamaId,
      userId
    );


    // ----------------------------------------
    // 4. Send response
    // ----------------------------------------

    return res.status(200).json({

      success: true,

      message:
        'Chama deleted successfully'

    });

  } catch (error) {

    next(error);

  }

};

export const initiateSavingsDepositController = async (req, res, next) => {
  try {
    const { amount, phoneNumber, provider, callbackUrl } = req.body;
    // Wallet-funded deposits debit real prepaid balance - the PIN gate lives
    // here so it never travels inside the payment payload/metadata.
    if (String(provider || '').toLowerCase() === 'wallet') {
      await verifyMemberWalletPin(req.user._id, req.body.walletPin || req.body.pin);
    }
    const result = await initiateSavingsDeposit({
      chama: req.chama, membership: req.membership, userId: req.user._id, amount, phoneNumber,
      idempotencyKey: req.get('Idempotency-Key') || req.body.idempotencyKey,
      provider, callbackUrl,
      customerEmail: req.user?.email || null,
    });
    res.status(result.reused ? 200 : 201).json({ success: true, message: result.reused ? 'Existing payment request returned' : result.authorizationUrl ? 'Card payment link created' : 'M-Pesa prompt sent', data: { paymentIntent: result.intent, stk: result.stk || null, authorizationUrl: result.authorizationUrl || null, reference: result.reference || null } });
  } catch (error) { next(error); }
};

export const getPaymentIntentController = async (req, res, next) => {
  try {
    const query = { _id: req.params.paymentIntentId, owner_type: 'Chama', owner_id: req.chama._id };
    const hasAdminAccess = ['treasurer', 'admin', 'chairperson', 'owner'].includes(req.membership.role);
    if (!hasAdminAccess) {
      query.participant_id = req.membership._id;
    }
    const intent = await PaymentIntent.findOne(query);
    if (!intent) return res.status(404).json({ success: false, message: 'Payment intent not found' });
    res.json({ success: true, data: { paymentIntent: intent } });
  } catch (error) { next(error); }
};

export const reconcilePaymentIntentController = async (req, res, next) => {
  try {
    const query = { _id: req.params.paymentIntentId, owner_type: 'Chama', owner_id: req.chama._id };
    const hasAdminAccess = ['treasurer', 'admin', 'chairperson', 'owner'].includes(req.membership.role);
    if (!hasAdminAccess) {
      query.participant_id = req.membership._id;
    }
    const intentExists = await PaymentIntent.findOne(query);
    if (!intentExists) return res.status(404).json({ success: false, message: 'Payment intent not found' });

    const intent = await reconcileSavingsIntent({ intentId: req.params.paymentIntentId, chamaId: req.chama._id });
    res.json({ success: true, data: { paymentIntent: intent } });
  } catch (error) { next(error); }
};

export const updateMgrSettingsController = async (req, res, next) => {
  try {
    const plan = await upsertMgrSettings({ chama: req.chama, userId: req.user._id, ...req.body });
    res.json({ success: true, message: 'MGR settings saved', data: { plan } });
  } catch (error) { next(error); }
};

export const getMgrOverviewController = async (req, res, next) => {
  try {
    const overview = await getMgrOverview(req.chama._id);
    res.json({ success: true, data: overview });
  } catch (error) { next(error); }
};

export const getMgrHistoryController = async (req, res, next) => {
  try {
    const overview = await getMgrOverview(req.chama._id);
    res.json({ success: true, data: { history: overview.history, round: overview.round } });
  } catch (error) { next(error); }
};

export const markMgrPaidController = async (req, res, next) => {
  try {
    const result = await markMgrObligationPaid({
      chamaId: req.chama._id,
      memberId: req.params.memberId,
      userId: req.user._id,
    });
    res.status(200).json({ success: true, message: 'Payment recorded', data: result });
  } catch (error) { next(error); }
};

export const recordMgrReminderController = async (req, res, next) => {
  try {
    const reminder = await recordMgrReminder({
      chamaId: req.chama._id,
      obligationId: req.body.obligationId,
      channel: req.body.channel,
      message: req.body.message,
      userId: req.user._id,
    });
    res.status(201).json({ success: true, data: { reminder } });
  } catch (error) { next(error); }
};
