package et.nlt.ngelp.modules.products.domain;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GuaranteeProductVersionRepository extends JpaRepository<GuaranteeProductVersion, UUID> {

    List<GuaranteeProductVersion> findByProductIdOrderByVersionNumberDesc(UUID productId);

    Optional<GuaranteeProductVersion> findByProductIdAndVersionNumber(UUID productId, Integer versionNumber);

    /**
     * Resolves the published product version in force on {@code onDate}. This is the mechanism that
     * guarantees the correct effective rule version is applied to new transactions without changing
     * already-issued instruments (SRS 4.3).
     */
    @Query("""
            select v from GuaranteeProductVersion v
            where v.productId = :productId
              and v.status = et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion.VersionStatus.PUBLISHED
              and v.effectiveFrom <= :onDate
              and (v.effectiveTo is null or v.effectiveTo > :onDate)
            order by v.versionNumber desc
            """)
    List<GuaranteeProductVersion> findEffective(@Param("productId") UUID productId, @Param("onDate") LocalDate onDate);

    @Query("""
            select count(v) from GuaranteeProductVersion v
            where v.productId = :productId
              and v.status = et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion.VersionStatus.PUBLISHED
            """)
    long countPublished(@Param("productId") UUID productId);
}