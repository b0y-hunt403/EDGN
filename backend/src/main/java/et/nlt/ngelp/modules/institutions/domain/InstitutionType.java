package et.nlt.ngelp.modules.institutions.domain;

/** Institution classification used for onboarding checklists, product eligibility and data sharing. */
public enum InstitutionType {
    /** Bank, microfinance institution, insurer, guarantee fund or development finance institution. */
    ISSUER,
    /** Applicant organization: supplier, contractor, SME, startup or other guarantee applicant. */
    APPLICANT_ORGANIZATION,
    /** Procuring entity, public body, lender, buyer or customs authority entitled to guarantee protection. */
    BENEFICIARY,
    /** Authorized regulator or oversight body with a documented legal mandate. */
    REGULATOR,
    /** NEXT-LEVEL TECHNOLOGIES PLC - platform operator. */
    PLATFORM_OPERATOR
}