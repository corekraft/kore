package dev.kore.sessionmapper;

import jakarta.ws.rs.core.Response;
import java.util.List;
import org.keycloak.OAuthErrorException;
import org.keycloak.models.ClientSessionContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.ProtocolMapperModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.protocol.oidc.OIDCLoginProtocol;
import org.keycloak.protocol.oidc.mappers.AbstractOIDCProtocolMapper;
import org.keycloak.protocol.oidc.mappers.OIDCAccessTokenMapper;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.AccessToken;
import org.keycloak.services.ErrorResponseException;

public final class SessionClaimMapper extends AbstractOIDCProtocolMapper implements OIDCAccessTokenMapper {

    private static final String PROVIDER_ID = "kore-session-claim";
    private static final String CLAIM = "kore_session";

    @Override
    public AccessToken transformAccessToken(
            AccessToken token,
            ProtocolMapperModel mappingModel,
            KeycloakSession session,
            UserSessionModel userSession,
            ClientSessionContext clientSessionContext) {
        String scope = clientSessionContext.getClientSession().getNote(OIDCLoginProtocol.SCOPE_PARAM);
        SessionNameResult result = SessionName.parse(scope == null ? "" : scope);
        if (result.problem().isPresent()) {
            throw new ErrorResponseException(
                    OAuthErrorException.INVALID_SCOPE,
                    result.problem().get(),
                    Response.Status.BAD_REQUEST);
        }
        result.name().ifPresent(name -> token.setOtherClaims(CLAIM, name));
        return token;
    }

    @Override
    public String getId() {
        return PROVIDER_ID;
    }

    @Override
    public String getDisplayCategory() {
        return TOKEN_MAPPER_CATEGORY;
    }

    @Override
    public String getDisplayType() {
        return "Kore session claim";
    }

    @Override
    public String getHelpText() {
        return "Sets the claim kore_session to the session name in the scope. Refuses the token when the session name is invalid.";
    }

    @Override
    public List<ProviderConfigProperty> getConfigProperties() {
        return List.of();
    }
}
