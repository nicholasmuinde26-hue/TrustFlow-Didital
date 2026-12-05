import mongoose from 'mongoose';


// ========================================
// CHAMA SCHEMA
// ========================================

const chamaSchema = new mongoose.Schema(
  {

    // ========================================
    // CHAMA NAME
    // ========================================

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },


    // ========================================
    // MONTHLY SAVINGS
    // ========================================

    monthly_savings: {
      type: Number,
      required: true,
      min: 1
    },


    // ========================================
    // CHAMA CREATOR
    // ========================================
    //
    // This identifies the User who originally
    // created the Chama.
    //
    // It does NOT determine the current role.
    //
    // The creator's role is stored in:
    //
    // ChamaMembership.role
    //
    // ========================================

    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },


    // ========================================
    // CHAMA TYPE
    // ========================================
    //
    // 'standard' -> a regular rotating-savings/investment Chama.
    // 'burial'   -> a burial/welfare Chama, which additionally gets
    //               a BurialChamaProfile (see modules/burialChama)
    //               configured through the setup wizard right after
    //               creation. Chosen once, at creation time.
    //
    // ========================================

    chama_type: {
      type: String,
      enum: [
        'standard',
        'burial'
      ],
      default: 'standard'
    },

    // Organization family and subtype are descriptive metadata. They do not
    // determine which features are enabled; workspace_config.modules does.
    organization_family: {
      type: String,
      enum: ['chama', 'sacco', 'cooperative'],
      default: 'chama',
      index: true,
    },
    organization_type: { type: String, default: 'custom', trim: true, maxlength: 60 },

    // ========================================
    // LEGAL / REGISTRATION STATUS
    // ========================================
    //
    // A chama has NO separate legal personality - unlike a SACCO or a
    // registered society it cannot own property, sue, or borrow in its
    // own name. Groups that do register typically do so under the
    // Societies Act (Cap 108) or the Cooperative Societies Act. Banks
    // and partners ask for this, so it is recorded explicitly rather
    // than inferred from organization_family.
    //
    //   status     -> unregistered | pending | registered
    //   type       -> which law it is registered under (null while
    //                 unregistered/pending)
    // ========================================

    registration: {
      status: {
        type: String,
        enum: ['unregistered', 'pending', 'registered'],
        default: 'unregistered'
      },
      type: {
        type: String,
        enum: [
          'societies_act',
          'cooperative_societies_act',
          'companies_act',
          'sacco',
          'trust',
          'other',
          null
        ],
        default: null
      },
      number: { type: String, trim: true, maxlength: 80, default: '' },
      registrar: { type: String, trim: true, maxlength: 160, default: '' },
      registered_at: { type: Date, default: null }
    },


    // ========================================
    // TREASURER CONTROLS — OUTFLOW MAKER-CHECKER
    // ========================================
    //
    // Group-level policy for every money OUT of the chama (MGR payouts,
    // loan disbursements, B2C sends, withdrawals). The treasurer (or
    // whoever holds the disbursement role) initiates; this many distinct
    // officials from the eligible pool must sign off before funds move.
    //
    //   required_signatures -> N in an N-of-M rule (e.g. 2)
    //   eligible_roles      -> the M pool (e.g. chairperson, secretary,
    //                          treasurer -> "2-of-3")
    //   cooling_off_hours   -> after a payee's phone changes or a new
    //                          payee is added, B2C payouts to that payee
    //                          are held this long while officials are
    //                          alerted. 0 disables the hold.
    //
    // ========================================

    treasurer_controls: {
      outflows: {
        required_signatures: { type: Number, default: 2, min: 1, max: 5 },
        eligible_roles: {
          type: [String],
          enum: ['chairperson', 'secretary', 'treasurer', 'vice_chairperson', 'auditor', 'committee_member'],
          default: ['chairperson', 'secretary', 'treasurer']
        },
        cooling_off_hours: { type: Number, default: 24, min: 0, max: 720 }
      }
    },


    // ========================================
    // CHAMA STATUS
    // ========================================

    status: {
      type: String,
      enum: [
        'active',
        'inactive',
        'closed'
      ],
      default: 'active'
    },


    // ========================================
    // VISIBILITY
    // ========================================
    //
    // 'public'  -> discoverable in the "Browse Public Chamas" list
    //              shown to any authenticated user looking to join.
    // 'private' -> only reachable via the join code or an invite link.
    //
    // Either way, joining still requires Treasurer/Chairperson
    // approval (see ChamaMembership status 'pending') — visibility
    // only controls whether the Chama can be *found*, not whether a
    // request is auto-approved.
    //
    // ========================================

    visibility: {
      type: String,
      enum: [
        'public',
        'private'
      ],
      default: 'private'
    },


    // ========================================
    // WORKSPACE CONFIG
    // ========================================
    //
    // Which feature modules this chama's workspace contains (loans, MGR,
    // assets, polls ...). See constants/workspaceModules.constants.js for the
    // catalog and presets.
    //
    //   preset  -> which template it started from (informational)
    //   modules -> { loans: { enabled: false }, mgr: { enabled: true }, ... }
    //
    // A chama WITHOUT this field (created before configurable workspaces)
    // is resolved from its chama_type by getEnabledModules(), so nothing
    // changes for it until scripts/backfillWorkspaceConfig.js is run - and
    // nothing changes even after, because the backfill writes the exact
    // legacy module set.
    //
    // Switching a module off hides and blocks it; it never deletes data.
    //
    // ========================================

    workspace_config: {
      preset: { type: String, default: 'standard' },
      modules: { type: mongoose.Schema.Types.Mixed, default: undefined },
      terminology: { type: mongoose.Schema.Types.Mixed, default: () => ({ workspace: 'Chama', module_labels: {} }) },
      version: { type: Number, default: 1 },
      // Version of the WorkspaceTemplate this config was last bulk-applied
      // from. Used to make template re-runs idempotent. Not set for configs
      // built straight from a preset at creation time.
      template_version: { type: Number, default: null },
      configured_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      configured_at: { type: Date, default: null }
    },


    // ========================================
    // JOIN CODE
    // ========================================
    //
    // A short, persistent, human-shareable code generated when the
    // Chama is created. Visible only to the Chairperson and Treasurer
    // (see chamaOperations.service.js getJoinCode), who can share it
    // with prospective members so they can join directly via
    // "Enter Invitation Code" instead of a link.
    //
    // Unlike ChamaInvitation.token, this code does NOT expire and is
    // NOT single-use — it lives for as long as the Chama does, and
    // can be regenerated (invalidating the old code) if it leaks.
    //
    // ========================================

    join_code: {
      type: String,
      unique: true,
      sparse: true,
      index: true
    },

    // Optional join requirement: the lowest Personal Trust grade a
    // requester must hold before their join request is accepted. '' means
    // no requirement (the default). Solo users build this score in
    // Personal Space; verified evidence is needed for B+ and above
    // because self-reported scores are capped.
    join_requirements: {
      min_personal_trust_grade: {
        type: String,
        enum: ['', 'C', 'D', 'B', 'B+', 'A', 'A+'],
        default: ''
      },
      // Minimum person-level verification level to join ('' = none).
      // L0 phone, L1 device, L2 vouched (in this group), L3 proven,
      // L4 registry-checked ID. See modules/verification.
      min_verification_level: {
        type: String,
        enum: ['', 'L0', 'L1', 'L2', 'L3', 'L4'],
        default: ''
      }
    },

    // Minimum person-level verification level required BEFORE someone
    // can be promoted into a management role (treasurer, secretary,
    // auditor, chairperson, committee_member). '' = no extra requirement
    // beyond the role-change rules that already exist. The plan's end
    // state is L4 (registry ID) for official roles; until the ID vendor
    // is live, groups can set L2/L3 here.
    role_requirements: {
      min_verification_level: {
        type: String,
        enum: ['', 'L0', 'L1', 'L2', 'L3', 'L4'],
        default: ''
      }
    }

  },
  {
    timestamps: true
  }
);


// ========================================
// EXPORT MODEL
// ========================================

export default mongoose.model(
  'Chama',
  chamaSchema
);
