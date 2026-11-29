package et.nlt.ngelp.modules.identity.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;

@Entity
@Table(name = "role_permission")
@IdClass(RolePermission.Key.class)
public class RolePermission {

    @Id
    @Column(name = "role_code", length = 60, nullable = false)
    private String roleCode;

    @Id
    @Column(name = "permission_code", length = 80, nullable = false)
    private String permissionCode;

    public RolePermission() {
    }

    public RolePermission(String roleCode, String permissionCode) {
        this.roleCode = roleCode;
        this.permissionCode = permissionCode;
    }

    public String getRoleCode() {
        return roleCode;
    }

    public void setRoleCode(String roleCode) {
        this.roleCode = roleCode;
    }

    public String getPermissionCode() {
        return permissionCode;
    }

    public void setPermissionCode(String permissionCode) {
        this.permissionCode = permissionCode;
    }

    @jakarta.persistence.Embeddable
    public static class Key implements Serializable {
        private String roleCode;
        private String permissionCode;

        public Key() {
        }

        public Key(String roleCode, String permissionCode) {
            this.roleCode = roleCode;
            this.permissionCode = permissionCode;
        }

        public String getRoleCode() {
            return roleCode;
        }

        public String getPermissionCode() {
            return permissionCode;
        }

        @Override
        public boolean equals(Object other) {
            if (this == other) {
                return true;
            }
            if (!(other instanceof Key key)) {
                return false;
            }
            return java.util.Objects.equals(roleCode, key.roleCode)
                    && java.util.Objects.equals(permissionCode, key.permissionCode);
        }

        @Override
        public int hashCode() {
            return java.util.Objects.hash(roleCode, permissionCode);
        }
    }
}