package et.nlt.ngelp.modules.identity.domain;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;

@Service
public class IdentityService {

    private final UserRoleAssignmentRepository assignmentRepository;
    private final RoleRepository roleRepository;
    private final PlatformUserRepository userRepository;
    private final AuthorizationService authorizationService;

    public IdentityService(UserRoleAssignmentRepository assignmentRepository, RoleRepository roleRepository,
            PlatformUserRepository userRepository, AuthorizationService authorizationService) {
        this.assignmentRepository = assignmentRepository;
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
        this.authorizationService = authorizationService;
    }

    @Transactional(readOnly = true)
    public Set<String> effectiveRoles(AuthenticatedActor actor, UUID institutionId) {
        UUID userId = userIdOf(actor);
        if (userId == null) {
            return Set.of();
        }
        List<UserRoleAssignment> assignments = institutionId == null
                ? assignmentRepository.findByUserIdAndStatus(userId, UserRoleAssignment.AssignmentStatus.ACTIVE)
                : assignmentRepository.findByUserIdAndInstitutionIdAndStatus(userId, institutionId,
                        UserRoleAssignment.AssignmentStatus.ACTIVE);
        Instant now = Instant.now();
        Set<String> roles = new HashSet<>();
        for (UserRoleAssignment assignment : assignments) {
            if (assignment.isEffective(now)) {
                roles.add(assignment.getRoleCode());
            }
        }
        return roles;
    }

    @Transactional(readOnly = true)
    public boolean hasActiveMembership(UUID institutionId) {
        AuthenticatedActor actor = authorizationService.requireActor();
        return !effectiveRoles(actor, institutionId).isEmpty();
    }

    @Transactional(readOnly = true)
    public List<UserRoleAssignment> listAssignments(UUID institutionId, boolean crossTenant) {
        AuthenticatedActor actor = authorizationService.requireActor();
        if (!crossTenant) {
            authorizationService.assertInstitutionAccess(institutionId, actor);
        } else {
            authorizationService.assertPermission(AuthenticatedActor.Permissions.USER_READ, actor);
        }
        return assignmentRepository.findByInstitutionIdAndStatus(institutionId,
                UserRoleAssignment.AssignmentStatus.ACTIVE);
    }

    private UUID userIdOf(AuthenticatedActor actor) {
        return userRepository.findByIdentitySubject(actor.subject()).map(PlatformUser::getId).orElse(null);
    }
}