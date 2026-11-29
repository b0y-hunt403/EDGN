package et.nlt.ngelp.modules.identity.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PlatformUserRepository extends JpaRepository<PlatformUser, UUID> {

    Optional<PlatformUser> findByIdentitySubject(String identitySubject);

    Optional<PlatformUser> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);
}