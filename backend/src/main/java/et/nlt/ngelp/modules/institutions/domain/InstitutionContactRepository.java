package et.nlt.ngelp.modules.institutions.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface InstitutionContactRepository extends JpaRepository<InstitutionContact, UUID> {

    List<InstitutionContact> findByInstitutionIdAndActiveTrueOrderByFullName(UUID institutionId);

    Optional<InstitutionContact> findByIdAndInstitutionId(UUID id, UUID institutionId);
}