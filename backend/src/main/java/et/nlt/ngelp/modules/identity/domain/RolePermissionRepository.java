package et.nlt.ngelp.modules.identity.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RolePermissionRepository extends JpaRepository<RolePermission, RolePermission.Key> {

    @Query("select rp.roleCode from RolePermission rp where rp.permissionCode = :permissionCode")
    List<String> findRolesByPermission(@Param("permissionCode") String permissionCode);

    @Query("select rp.permissionCode from RolePermission rp where rp.roleCode = :roleCode order by rp.permissionCode")
    List<String> findPermissionsByRole(@Param("roleCode") String roleCode);
}