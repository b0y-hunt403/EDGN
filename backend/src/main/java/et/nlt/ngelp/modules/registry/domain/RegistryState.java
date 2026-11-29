package et.nlt.ngelp.modules.registry.domain;

/**
 * Registry state (SRS 7.2). Receipt of a signed instrument is <em>not</em> legal issuance; the
 * issuer must confirm the issuance before the record becomes REGISTERED.
 */
public enum RegistryState {
    /** Signed instrument received from the issuer but not yet issuer-confirmed. */
    SUBMITTED,
    /** Issuer has confirmed issuance through an authenticated authorized interface. */
    ISSUER_CONFIRMED,
    /** Confirmed and published in the national guarantee registry. */
    REGISTERED,
    /** Under an open dispute or authenticity challenge. Does not void the instrument. */
    DISPUTED,
    /** Replaced by a later instrument version; historical evidence retained. */
    SUPERSEDED
}