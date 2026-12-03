package et.nlt.ngelp.modules.institutions;

import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;

final class AuthorizationSupport {

    private AuthorizationSupport() {
    }

    static AuthenticatedActor currentManagingActor(AuthorizationService authorizationService) {
        AuthenticatedActor actor = et.nlt.ngelp.common.security.AuthenticationSupport.currentActor();
        if (!actor.hasPermission(AuthenticatedActor.Permissions.INSTITUTION_MANAGE)
                && !authorizationService.hasCrossTenantMandate(actor)) {
            throw new et.nlt.ngelp.common.error.NgelpException(
                    et.nlt.ngelp.common.error.ErrorCode.FORBIDDEN,
                    "Permission 'institution:manage' is required");
        }
        return actor;
    }
}