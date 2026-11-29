package et.nlt.ngelp.modules.identity.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Granted authority in {@code module:action} form. Referenced by {@link Role}. */
@Entity
@Table(name = "app_permission")
public class Permission {

    @Id
    @Column(name = "code", length = 80, nullable = false)
    private String code;

    @Column(name = "description", length = 400)
    private String description;

    @Column(name = "sensitive", nullable = false)
    private boolean sensitive;

    public Permission() {
    }

    public Permission(String code, String description, boolean sensitive) {
        this.code = code;
        this.description = description;
        this.sensitive = sensitive;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public boolean isSensitive() {
        return sensitive;
    }

    public void setSensitive(boolean sensitive) {
        this.sensitive = sensitive;
    }
}