package et.nlt.ngelp.common.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Helper that resolves the current actor without throwing for unauthenticated public endpoints. */
public final class AuthenticationSupport {

    private AuthenticationSupport() {
    }

    public static AuthenticatedActor currentActor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new et.nlt.ngelp.common.error.NgelpException(
                    et.nlt.ngelp.common.error.ErrorCode.UNAUTHENTICATED);
        }
        return ActorResolver.from(authentication);
    }
}