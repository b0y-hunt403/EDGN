package et.nlt.ngelp.modules.products.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** Stable guarantee product identity. Rules live on {@link GuaranteeProductVersion}. */
@Entity
@Table(name = "guarantee_product", indexes = {
        @Index(name = "ux_guarantee_product_code", columnList = "code", unique = true),
        @Index(name = "ix_guarantee_product_type", columnList = "guarantee_type")
})
public class GuaranteeProduct extends BaseEntity {

    @Column(name = "code", nullable = false, length = 60)
    private String code;

    @Column(name = "name", nullable = false, length = 200)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "guarantee_type", nullable = false, length = 40)
    private GuaranteeType guaranteeType;

    @Column(name = "description", length = 1000)
    private String description;

    @Column(name = "active", nullable = false)
    private boolean active = true;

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

    public GuaranteeType getGuaranteeType() {
        return guaranteeType;
    }

    public void setGuaranteeType(GuaranteeType guaranteeType) {
        this.guaranteeType = guaranteeType;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}