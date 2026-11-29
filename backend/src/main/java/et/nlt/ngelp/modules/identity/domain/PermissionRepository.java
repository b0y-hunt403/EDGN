package et.nlt.ngelp.modules.identity.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PermissionRepository extends JpaRepository<Permission, String> {

    @Query("select p.code from Permission p order by p.code")
    List<String> findAllCodes();
}