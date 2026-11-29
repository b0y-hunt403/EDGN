package et.nlt.ngelp.modules.products.domain;

import java.util.Locale;

/**
 * The twelve configurable guarantee categories defined by the SRS (chapter 5).
 *
 * <p>The catalogue is data-driven: legal terms, amounts, fees, eligibility conditions and approval
 * paths are configured per product version, never hard-coded in application logic. The SRS is
 * explicit that terms remain "proposed baselines" until approved by the responsible institution.
 */
public enum GuaranteeType {

    BID_GUARANTEE("Bid Guarantee"),
    PERFORMANCE_GUARANTEE("Performance Guarantee"),
    ADVANCE_PAYMENT_GUARANTEE("Advance Payment Guarantee"),
    RETENTION_GUARANTEE("Retention Guarantee"),
    PAYMENT_GUARANTEE("Payment Guarantee"),
    SUPPLIERS_CREDIT_GUARANTEE("Suppliers' Credit Guarantee"),
    CUSTOMS_DUTY_GUARANTEE("Customs Duty Guarantee"),
    CUSTOMS_DISPUTE_GUARANTEE("Customs Dispute Guarantee"),
    LOAN_CREDIT_GUARANTEE("Loan / Credit Guarantee"),
    SHIPPING_STEAMERS_GUARANTEE("Shipping / Steamer's Guarantee"),
    FOREIGN_BANK_GUARANTEE("Foreign Bank Guarantee"),
    OTHER_CONTRACT_GUARANTEE("Other Contract Guarantee");

    private final String displayName;

    GuaranteeType(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String code() {
        return name();
    }

    public static GuaranteeType fromCode(String code) {
        if (code == null || code.isBlank()) {
            return null;
        }
        try {
            return GuaranteeType.valueOf(code.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_'));
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}