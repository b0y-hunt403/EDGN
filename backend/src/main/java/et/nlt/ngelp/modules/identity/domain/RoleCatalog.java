package et.nlt.ngelp.modules.identity.domain;

/**
 * Platform role catalogue. Roles are seeded by Flyway migration and referenced by
 * {@code user_role_assignment}. Role codes are part of the Keycloak realm contract and must match
 * the {@code roles} claim emitted to the API.
 */
public final class RoleCatalog {

    private RoleCatalog() {
    }

    // Platform-level roles
    public static final String PLATFORM_OPERATOR = "PLATFORM_OPERATOR";
    public static final String PLATFORM_AUDITOR = "PLATFORM_AUDITOR";
    public static final String REGULATOR = "REGULATOR";

    // Institution administration
    public static final String INSTITUTION_ADMIN = "INSTITUTION_ADMIN";
    public static final String INSTITUTION_AUDITOR = "INSTITUTION_AUDITOR";

    // Issuer (maker / checker / approver / signatory) - segregation of duties applies between them
    public static final String ISSUER_MAKER = "ISSUER_MAKER";
    public static final String ISSUER_CHECKER = "ISSUER_CHECKER";
    public static final String ISSUER_APPROVER = "ISSUER_APPROVER";
    public static final String ISSUER_SIGNATORY = "ISSUER_SIGNATORY";

    // Applicant side
    public static final String APPLICANT = "APPLICANT";
    public static final String APPLICANT_REPRESENTATIVE = "APPLICANT_REPRESENTATIVE";

    // Beneficiary side
    public static final String BENEFICIARY = "BENEFICIARY";
    public static final String BENEFICIARY_OFFICER = "BENEFICIARY_OFFICER";

    // Dispute module (SRS 9.6.1)
    public static final String DISPUTE_OFFICER = "DISPUTE_OFFICER";
    public static final String DISPUTE_INVESTIGATOR = "DISPUTE_INVESTIGATOR";
    public static final String DISPUTE_DECISION_MAKER = "DISPUTE_DECISION_MAKER";

    // Service identity used by certified institutional adapters
    public static final String INTEGRATION_SERVICE = "INTEGRATION_SERVICE";

    // Maker-Checker-Approver stage assignments
    public static final String STAGE_MAKER = "MAKER";
    public static final String STAGE_CHECKER = "CHECKER";
    public static final String STAGE_APPROVER = "APPROVER";
}