package et.nlt.ngelp.common.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Convenience accessor for the trusted authenticated actor. */
public final class AuthenticationContext {

    private AuthenticationContext() {
    }

    public static AuthenticatedActor current() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new et.nlt.ngelp.common.error.NgelpException(et.nlt.ngelp.common.error.ErrorCode.UNAUTHENTICATED);
        }
        return ActorResolver.from(authentication);
    }
}