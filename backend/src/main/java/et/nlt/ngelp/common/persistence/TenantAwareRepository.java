package et.nlt.ngelp.common.persistence;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.repository.NoRepositoryBean;

import jakarta.persistence.criteria.Predicate;

@NoRepositoryBean
public interface TenantAwareRepository<T extends TenantEntity>
        extends JpaRepository<T, UUID>, JpaSpecificationExecutor<T> {

    default Specification<T> inTenant(UUID tenantId, Specification<T> specification) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>(2);
            predicates.add(cb.equal(root.get("institutionId"), tenantId));
            if (specification != null) {
                Predicate extra = specification.toPredicate(root, query, cb);
                if (extra != null) {
                    predicates.add(extra);
                }
            }
            return predicates.size() == 1 ? predicates.get(0) : cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    default List<T> findAllByTenant(UUID tenantId, Specification<T> specification) {
        return findAll(inTenant(tenantId, specification));
    }

    default Page<T> findAllByTenant(UUID tenantId, Specification<T> specification, Pageable pageable) {
        return findAll(inTenant(tenantId, specification), pageable);
    }

    default long countByTenant(UUID tenantId, Specification<T> specification) {
        return count(inTenant(tenantId, specification));
    }

    default T findOneByTenant(UUID tenantId, UUID id) {
        if (id == null || tenantId == null) {
            return null;
        }
        return findOne((root, query, cb) -> cb.and(cb.equal(root.get("institutionId"), tenantId),
                cb.equal(root.get("id"), id))).orElse(null);
    }
}