package et.nlt.ngelp.modules.identity.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface RoleRepository extends JpaRepository<Role, String> {

    @Query("select r from Role r order by r.code")
    List<Role> findAllOrdered();
}