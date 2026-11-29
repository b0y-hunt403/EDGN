package et.nlt.ngelp.modules.products.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GuaranteeProductRepository extends JpaRepository<GuaranteeProduct, UUID> {

    Optional<GuaranteeProduct> findByCode(String code);

    List<GuaranteeProduct> findByActiveTrueOrderByCode();

    List<GuaranteeProduct> findByGuaranteeTypeOrderByCode(GuaranteeType type);
}