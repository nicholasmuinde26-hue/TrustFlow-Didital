import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLOCKED_STATUS_TARGETS,
  CASE_COMMITTEE_ROLES,
  CASE_OFFICIAL_ROLES,
  CASE_STATUS_TRANSITIONS,
  OFFICIAL_ONLY_TARGETS,
  canRoleMakeTransition,
  nextCaseStatuses,
  rolesAllowedForTarget,
} from '../caseWorkflow.js';

test('every status in the table has a defined (possibly empty) transition list', () => {
  for (const status of Object.keys(CASE_STATUS_TRANSITIONS)) {
    assert.ok(Array.isArray(CASE_STATUS_TRANSITIONS[status]), `${status} transitions`);
  }
});

test('terminal statuses have no outgoing transitions', () => {
  assert.deepEqual(nextCaseStatuses('cancelled'), []);
  assert.deepEqual(nextCaseStatuses('closed'), []);
  assert.deepEqual(nextCaseStatuses('disbursed'), []);
  assert.deepEqual(nextCaseStatuses('confirmed'), []);
  assert.deepEqual(nextCaseStatuses('nonexistent'), []);
});

test('blocked targets never appear as next statuses', () => {
  // committee_review -> approved is in the raw table but blocked for the
  // generic status endpoint (committee vote handles it instead).
  assert.ok(CASE_STATUS_TRANSITIONS.committee_review.includes('approved'));
  assert.ok(!nextCaseStatuses('committee_review').includes('approved'));
  assert.ok(!nextCaseStatuses('approved').includes('payment_authorized'));
});

test('happy path: reported -> documents -> review -> verified -> eligibility -> benefit -> committee', () => {
  assert.ok(nextCaseStatuses('reported').includes('under_review'));
  assert.ok(nextCaseStatuses('under_review').includes('verified'));
  assert.ok(nextCaseStatuses('verified').includes('eligibility_check'));
  assert.ok(nextCaseStatuses('eligibility_check').includes('benefit_calculated'));
  assert.ok(nextCaseStatuses('benefit_calculated').includes('committee_review'));
});

test('rejection is reachable from every pre-approval stage', () => {
  for (const status of ['under_review', 'verified', 'eligibility_check', 'benefit_calculated', 'committee_review']) {
    assert.ok(nextCaseStatuses(status).includes('rejected'), `${status} -> rejected`);
  }
});

test('appeal loop: rejected/approved can appeal back into review', () => {
  assert.ok(nextCaseStatuses('rejected').includes('appeal'));
  assert.ok(nextCaseStatuses('appeal').includes('under_review'));
  assert.ok(nextCaseStatuses('appeal').includes('rejected'));
});

test('members and non-official roles cannot make transitions', () => {
  for (const role of ['member', 'auditor', undefined, '']) {
    assert.equal(canRoleMakeTransition(role, 'under_review', 'documentation_required'), false, `role=${role}`);
    assert.equal(canRoleMakeTransition(role, 'under_review', 'rejected'), false, `role=${role} reject`);
  }
});

test('committee_member can advance routine stages but not verify or reject', () => {
  assert.equal(canRoleMakeTransition('committee_member', 'reported', 'under_review'), true);
  assert.equal(canRoleMakeTransition('committee_member', 'under_review', 'documentation_required'), true);
  assert.equal(canRoleMakeTransition('committee_member', 'under_review', 'verified'), false);
  assert.equal(canRoleMakeTransition('committee_member', 'under_review', 'rejected'), false);
  assert.equal(canRoleMakeTransition('committee_member', 'verified', 'rejected'), false);
});

test('verified target is treasurer-only', () => {
  assert.equal(canRoleMakeTransition('treasurer', 'under_review', 'verified'), true);
  assert.equal(canRoleMakeTransition('chairperson', 'under_review', 'verified'), false);
  assert.equal(canRoleMakeTransition('secretary', 'under_review', 'verified'), false);
});

test('rejected target requires an official', () => {
  for (const role of CASE_OFFICIAL_ROLES) {
    assert.equal(canRoleMakeTransition(role, 'committee_review', 'rejected'), true, role);
  }
});

test('invalid jumps are refused regardless of role', () => {
  assert.equal(canRoleMakeTransition('chairperson', 'reported', 'disbursed'), false);
  assert.equal(canRoleMakeTransition('chairperson', 'reported', 'verified'), false);
  assert.equal(canRoleMakeTransition('treasurer', 'cancelled', 'under_review'), false);
  assert.equal(canRoleMakeTransition('treasurer', 'committee_review', 'payment_authorized'), false);
});

test('role sets match the backend contract', () => {
  assert.deepEqual(CASE_OFFICIAL_ROLES, ['chairperson', 'treasurer', 'secretary']);
  assert.deepEqual(CASE_COMMITTEE_ROLES, ['chairperson', 'treasurer', 'secretary', 'committee_member']);
  for (const target of OFFICIAL_ONLY_TARGETS) {
    assert.ok(rolesAllowedForTarget(target).includes('chairperson'), target);
    assert.ok(!rolesAllowedForTarget(target).includes('committee_member'), target);
  }
  assert.ok(rolesAllowedForTarget('under_review').includes('committee_member'));
});
