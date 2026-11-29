package et.nlt.ngelp.modules.identity.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Role definition. Seeded by migration; codes match the Keycloak {@code roles} claim. */
@Entity
@Table(name = "app_role")
public class Role {

    @Id
    @Column(name = "code", length = 60, nullable = false)
    private String code;

    @Column(name = "name", length = 120, nullable = false)
    private String name;

    @Column(name = "description", length = 400)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(name = "scope", nullable = false, length = 20)
    private RoleScope scope = RoleScope.INSTITUTION;

    @Column(name = "institution_scoped", nullable = false)
    private boolean institutionScoped = true;

    public enum RoleScope {
        PLATFORM, INSTITUTION
    }

    public Role() {
    }

    public Role(String code, String name, String description, RoleScope scope, boolean institutionScoped) {
        this.code = code;
        this.name = name;
        this.description = description;
        this.scope = scope;
        this.institutionScoped = institutionScoped;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public RoleScope getScope() {
        return scope;
    }

    public void setScope(RoleScope scope) {
        this.scope = scope;
    }

    public boolean isInstitutionScoped() {
        return institutionScoped;
    }

    public void setInstitutionScoped(boolean institutionScoped) {
        this.institutionScoped = institutionScoped;
    }
}