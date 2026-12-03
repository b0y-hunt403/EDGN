package et.nlt.ngelp.modules.claims;

import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.modules.registry.GuaranteeRegistryService;
import et.nlt.ngelp.modules.registry.domain.Guarantee;

@Component
public class GuaranteeAccess {

    private final GuaranteeRegistryService registryService;

    public GuaranteeAccess(GuaranteeRegistryService registryService) {
        this.registryService = registryService;
    }

    public Guarantee requireAccessible(UUID guaranteeId, String permission) {
        return registryService.requireAccessible(guaranteeId, permission);
    }

    @Transactional
    public void save(Guarantee guarantee) {
        registryService.repository().save(guarantee);
    }
}