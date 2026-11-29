package et.nlt.ngelp.modules.verification;

import org.springframework.stereotype.Component;

import et.nlt.ngelp.modules.registry.GuaranteeRegistryService;
import et.nlt.ngelp.modules.registry.domain.Guarantee;

/** Narrow lookup seam so the verification module does not depend on registry internals. */
@Component
public class GuaranteeLookup {

    private final GuaranteeRegistryService registryService;

    public GuaranteeLookup(GuaranteeRegistryService registryService) {
        this.registryService = registryService;
    }

    public Guarantee findByReferenceOrVerificationCode(String reference) {
        Guarantee guarantee = registryService.findByReference(reference);
        if (guarantee == null) {
            guarantee = registryService.findByVerificationCode(reference);
        }
        return guarantee;
    }
}