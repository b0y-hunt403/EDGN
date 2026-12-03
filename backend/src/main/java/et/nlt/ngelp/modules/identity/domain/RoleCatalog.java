package et.nlt.ngelp.modules.identity.domain;

public final class RoleCatalog {

    private RoleCatalog() {
    }

    public static final String PLATFORM_OPERATOR = "PLATFORM_OPERATOR";
    public static final String PLATFORM_AUDITOR = "PLATFORM_AUDITOR";
    public static final String REGULATOR = "REGULATOR";

    public static final String INSTITUTION_ADMIN = "INSTITUTION_ADMIN";
    public static final String INSTITUTION_AUDITOR = "INSTITUTION_AUDITOR";

    public static final String ISSUER_MAKER = "ISSUER_MAKER";
    public static final String ISSUER_CHECKER = "ISSUER_CHECKER";
    public static final String ISSUER_APPROVER = "ISSUER_APPROVER";
    public static final String ISSUER_SIGNATORY = "ISSUER_SIGNATORY";

    public static final String APPLICANT = "APPLICANT";
    public static final String APPLICANT_REPRESENTATIVE = "APPLICANT_REPRESENTATIVE";

    public static final String BENEFICIARY = "BENEFICIARY";
    public static final String BENEFICIARY_OFFICER = "BENEFICIARY_OFFICER";

    public static final String DISPUTE_OFFICER = "DISPUTE_OFFICER";
    public static final String DISPUTE_INVESTIGATOR = "DISPUTE_INVESTIGATOR";
    public static final String DISPUTE_DECISION_MAKER = "DISPUTE_DECISION_MAKER";

    public static final String INTEGRATION_SERVICE = "INTEGRATION_SERVICE";

    public static final String STAGE_MAKER = "MAKER";
    public static final String STAGE_CHECKER = "CHECKER";
    public static final String STAGE_APPROVER = "APPROVER";
}