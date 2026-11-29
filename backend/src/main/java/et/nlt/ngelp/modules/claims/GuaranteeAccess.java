package et.nlt.ngelp.modules.claims;

import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.modules.registry.GuaranteeRegistryService;
import et.nlt.ngelp.modules.registry.domain.Guarantee;

/**
 * Thin seam that lets the claims module read and persist a guarantee status change without
 * depending on registry internals. Cross-module writes always go through the owning module's
 * service.
 */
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