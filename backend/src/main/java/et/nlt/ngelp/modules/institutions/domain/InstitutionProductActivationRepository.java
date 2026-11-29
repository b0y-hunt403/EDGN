package et.nlt.ngelp.modules.institutions.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface InstitutionProductActivationRepository extends JpaRepository<InstitutionProductActivation, UUID> {

    List<InstitutionProductActivation> findByInstitutionId(UUID institutionId);

    List<InstitutionProductActivation> findByInstitutionIdAndActiveTrue(UUID institutionId);

    Optional<InstitutionProductActivation> findByInstitutionIdAndProductId(UUID institutionId, UUID productId);

    Optional<InstitutionProductActivation> findByIdAndInstitutionId(UUID id, UUID institutionId);
}