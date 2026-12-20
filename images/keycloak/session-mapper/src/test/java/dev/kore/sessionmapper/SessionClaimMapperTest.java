package dev.kore.sessionmapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockConstruction;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.List;
import java.util.ServiceLoader;
import org.junit.jupiter.api.Test;
import org.keycloak.OAuthErrorException;
import org.keycloak.models.AuthenticatedClientSessionModel;
import org.keycloak.models.ClientSessionContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.ProtocolMapperModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.protocol.ProtocolMapper;
import org.keycloak.protocol.oidc.OIDCLoginProtocol;
import org.keycloak.representations.AccessToken;
import org.keycloak.services.ErrorResponseException;
import org.mockito.MockedConstruction;

final class SessionClaimMapperTest {

    private static final String CLAIM = "kore_session";

    @Test
    void setsTheKoreSessionClaimToTheNameOfAValidSessionItem() {
        AccessToken token = transform("openid " + sessionItem("demo-agent"));

        assertEquals("demo-agent", token.getOtherClaims().get(CLAIM));
    }

    @Test
    void setsNoClaimWhenTheScopeHasNoSessionItem() {
        AccessToken token = transform("openid profile");

        assertFalse(token.getOtherClaims().containsKey(CLAIM));
    }

    @Test
    void setsNoClaimWhenTheClientSessionHasNoScopeNote() {
        AccessToken token = transform(null);

        assertFalse(token.getOtherClaims().containsKey(CLAIM));
    }

    @Test
    void refusesTheTokenWithInvalidScopeWhenTheSessionNameIsInvalid() {
        List<?> refusal = refusalArguments(sessionItem("demoAgent"));

        assertEquals(OAuthErrorException.INVALID_SCOPE, refusal.get(0));
        assertEquals(Response.Status.BAD_REQUEST, refusal.get(2));
    }

    @Test
    void theRefusalDescribesTheFixForTheCaller() {
        List<?> refusal = refusalArguments(sessionItem("demoAgent"));

        assertEquals(
                "The session name may use only lowercase letters, digits and hyphens. Replace each other character with one of these.",
                refusal.get(1));
    }

    @Test
    void registersTheMapperUnderTheProviderIdKoreSessionClaim() {
        ProtocolMapper registered = ServiceLoader.load(ProtocolMapper.class).stream()
                .filter(provider -> provider.type().equals(SessionClaimMapper.class))
                .findFirst()
                .map(ServiceLoader.Provider::get)
                .orElseThrow(() -> new AssertionError(
                        "No ProtocolMapper service entry names SessionClaimMapper. Add its class name to META-INF/services/org.keycloak.protocol.ProtocolMapper."));

        assertEquals("kore-session-claim", registered.getId());
    }

    private static String sessionItem(String name) {
        return "kore-session:" + name;
    }

    private static List<?> refusalArguments(String scope) {
        List<Object> arguments = new ArrayList<>();
        try (MockedConstruction<ErrorResponseException> refusals = mockConstruction(
                ErrorResponseException.class,
                (refusal, context) -> arguments.addAll(context.arguments()))) {
            assertThrows(ErrorResponseException.class, () -> transform("openid " + scope));
        }
        return arguments;
    }

    private static AccessToken transform(String scope) {
        AuthenticatedClientSessionModel clientSession = mock(AuthenticatedClientSessionModel.class);
        when(clientSession.getNote(OIDCLoginProtocol.SCOPE_PARAM)).thenReturn(scope);
        ClientSessionContext context = mock(ClientSessionContext.class);
        when(context.getClientSession()).thenReturn(clientSession);

        return new SessionClaimMapper().transformAccessToken(
                new AccessToken(),
                mock(ProtocolMapperModel.class),
                mock(KeycloakSession.class),
                mock(UserSessionModel.class),
                context);
    }
}
