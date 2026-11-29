package et.nlt.ngelp.modules.identity.domain;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRoleAssignmentRepository extends JpaRepository<UserRoleAssignment, UUID> {

    List<UserRoleAssignment> findByUserIdAndStatus(UUID userId, UserRoleAssignment.AssignmentStatus status);

    List<UserRoleAssignment> findByUserIdAndInstitutionIdAndStatus(UUID userId, UUID institutionId,
            UserRoleAssignment.AssignmentStatus status);

    List<UserRoleAssignment> findByInstitutionIdAndStatus(UUID institutionId,
            UserRoleAssignment.AssignmentStatus status);
}