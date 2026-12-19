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
private const val FIRST_VERSION = 1

class GrantService(
    private val store: GrantStore,
    private val policies: PolicyStore,
    private val provider: IdentityProviderPort,
    private val notices: NoticeSink,
    private val clock: Clock,
) {
    fun create(
        idempotencyKey: String,
        caller: String,
        provider: String,
        component: String,
        scopes: Set<String>,
    ): GrantRequest {
        store.findRequestByKey(idempotencyKey)?.let { stored ->
            return replay(stored, caller, provider, component, scopes)
        }
        val policy = effective(policies.find(provider, component), policies.find(provider, DEFAULT_SERVICE))
        val createdAt = clock.instant()
        val request =
            GrantRequest(
                id = UUID.randomUUID().toString(),
                caller = caller,
                provider = provider,
                component = component,
                scopes = scopes,
                state = initialStateOf(outcome(policy)),
                createdAt = createdAt,
                expiresAt = expiresAt(createdAt),
                version = FIRST_VERSION,
            )
        store.saveRequest(request)
        store.bindKey(idempotencyKey, request.id)
        return when (request.state) {
            RequestState.PENDING -> grant(request)
            RequestState.WAITING -> {
                notices.send(Channel.INBOX, request)
                notices.send(Channel.AGENT, request)
                request
            }
            else -> request
        }
    }

    fun read(id: String): GrantRequest =
        store.findRequest(id)
            ?: throw NoSuchElementException(
                "No grant request has the id `$id`. List the grant requests of a provider to find an id.",
            )

    fun list(provider: String): List<GrantRequest> = store.listRequests().filter { it.provider == provider }

    fun remove(id: String, expectedVersion: Int): GrantRequest {
        val request = read(id)
        if (request.state == RequestState.REMOVED) return request
        if (request.version != expectedVersion) throw StaleVersionException()
        when (request.state) {
            RequestState.REMOVED, RequestState.REFUSED -> return request
            RequestState.PENDING ->
                throw IllegalStateException(
                    "The grant request is still being granted. Send create with the same Idempotency-Key to finish it, then remove it.",
                )
            RequestState.WAITING, RequestState.GRANTED -> Unit
        }
        if (store.findGrant(id) != null) {
            provider.revokeScopes(request.caller, request.provider, request.component)
            store.removeGrant(id)
        }
        val removed = request.copy(state = RequestState.REMOVED, version = request.version + 1)
        store.saveRequest(removed)
        return removed
    }

    private fun replay(
        stored: GrantRequest,
        caller: String,
        provider: String,
        component: String,
        scopes: Set<String>,
    ): GrantRequest {
        if (stored.caller != caller || stored.provider != provider || stored.component != component || stored.scopes != scopes) {
            throw IllegalStateException(
                "The Idempotency-Key was used for another grant request. Send a new key for a new request.",
            )
        }
        return if (stored.state == RequestState.PENDING) grant(stored) else stored
    }

    private fun grant(request: GrantRequest): GrantRequest {
        provider.grantScopes(request.caller, request.provider, request.component, request.scopes)
        store.saveGrant(Grant(request.id, request.caller, request.provider, request.component, request.scopes))
        val granted = request.copy(state = RequestState.GRANTED, version = request.version + 1)
        store.saveRequest(granted)
        return granted
    }

    private fun initialStateOf(outcome: Outcome): RequestState =
        when (outcome) {
            Outcome.GRANTED -> RequestState.PENDING
            Outcome.WAITING -> RequestState.WAITING
            Outcome.REFUSED -> RequestState.REFUSED
        }
}
