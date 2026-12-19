package dev.kore.grants.service

import dev.kore.grants.decisions.Outcome
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.decisions.effective
import dev.kore.grants.decisions.outcome
import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.lifecycle.expiresAt
import dev.kore.grants.provider.IdentityProviderPort
import java.time.Clock
import java.util.UUID

private const val DEFAULT_SERVICE = "*"

class GrantService(
    private val store: GrantStore,
    private val policies: PolicyStore,
    private val provider: IdentityProviderPort,
    private val notices: NoticeSink,
    private val clock: Clock,
) {
    fun create(caller: String, provider: String, component: String, scopes: Set<String>): GrantRequest {
        val policy = effective(policies.find(provider, component), policies.find(provider, DEFAULT_SERVICE))
        val state = stateOf(outcome(policy))
        val createdAt = clock.instant()
        val request =
            GrantRequest(
                id = UUID.randomUUID().toString(),
                caller = caller,
                provider = provider,
                component = component,
                scopes = scopes,
                state = state,
                createdAt = createdAt,
                expiresAt = expiresAt(createdAt),
            )
        store.saveRequest(request)
        when (state) {
            RequestState.GRANTED -> {
                store.saveGrant(Grant(request.id, caller, provider, component, scopes))
                this.provider.grantScopes(caller, provider, component, scopes)
            }
            RequestState.WAITING -> {
                notices.send(Channel.INBOX, request)
                notices.send(Channel.AGENT, request)
            }
            RequestState.REFUSED, RequestState.REMOVED -> Unit
        }
        return request
    }

    fun read(id: String): GrantRequest =
        store.findRequest(id)
            ?: throw NoSuchElementException(
                "No grant request has the id `$id`. List the grant requests of a provider to find an id.",
            )

    fun list(provider: String): List<GrantRequest> = store.listRequests().filter { it.provider == provider }

    fun remove(id: String): GrantRequest {
        val request = read(id)
        if (store.findGrant(id) != null) {
            provider.revokeScopes(request.caller, request.provider, request.component)
            store.removeGrant(id)
        }
        val removed = request.copy(state = RequestState.REMOVED)
        store.saveRequest(removed)
        return removed
    }

    private fun stateOf(outcome: Outcome): RequestState =
        when (outcome) {
            Outcome.GRANTED -> RequestState.GRANTED
            Outcome.WAITING -> RequestState.WAITING
            Outcome.REFUSED -> RequestState.REFUSED
        }
}
