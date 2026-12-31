package dev.kore.grants.service

import dev.kore.grants.decisions.Outcome
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.decisions.effective
import dev.kore.grants.decisions.outcome
import dev.kore.grants.decisions.requireDecider
import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.lifecycle.expiresAt
import dev.kore.grants.lifecycle.isExpired
import dev.kore.grants.lifecycle.noticesDue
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
            RequestState.PENDING -> grant(request, null, null)
            RequestState.WAITING -> {
                notices.send(Channel.INBOX, request)
                notices.send(Channel.AGENT, request)
                request
            }
            else -> request
        }
    }

    fun read(id: String): GrantRequest = store.findRequest(id) ?: throw unknownRequest(id)

    fun unknownRequest(id: String): NoSuchElementException =
        NoSuchElementException(
            "No grant request has the id `$id`. List the grant requests of a provider to find an id.",
        )

    fun list(provider: String): List<GrantRequest> = store.listRequests().filter { it.provider == provider }

    fun listGrants(provider: String, caller: String?): List<Grant> =
        store.listRequests()
            .mapNotNull { store.findGrant(it.id) }
            .filter { it.provider == provider && (caller == null || it.caller == caller) }

    fun remove(id: String, expectedVersion: Int): GrantRequest {
        val request = read(id)
        if (request.state == RequestState.REMOVED) return request
        if (request.version != expectedVersion) throw StaleVersionException("remove")
        when (request.state) {
            RequestState.REMOVED, RequestState.REFUSED, RequestState.EXPIRED -> return request
            RequestState.PENDING -> throw RequestStillPendingException()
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

    fun decide(
        id: String,
        decision: Decision,
        reason: String,
        decidedBy: String,
        expectedVersion: Int,
    ): GrantRequest {
        val request = read(id)
        requireDecider(request.caller, decidedBy)
        if (storedOutcomeOf(request.state) == decision) return request
        if (request.version != expectedVersion) throw StaleVersionException("decide")
        return when {
            request.state == RequestState.WAITING && decision == Decision.APPROVE -> approve(request, decidedBy, reason)
            request.state == RequestState.WAITING -> refuse(request)
            request.state == RequestState.PENDING && decision == Decision.APPROVE -> grant(request, decidedBy, reason)
            request.state == RequestState.PENDING ->
                throw OutcomeConflictException(
                    "The grant request is still being granted, so it cannot be refused. Send decide with APPROVE to finish it.",
                )
            else ->
                throw OutcomeConflictException(
                    "The grant request is `${request.state}`, so a `$decision` decision cannot change it. Read the grant request to see its state; only a waiting request takes a decision.",
                )
        }
    }

    fun revoke(id: String, reason: String): Grant {
        val stored =
            store.findGrant(id)
                ?: throw NoSuchElementException(
                    "The grant request `$id` has no grant to revoke. Only an approved request has a grant. Read the grant request to see its state.",
                )
        if (stored.revokedAt != null) return stored
        provider.revokeScopes(stored.caller, stored.provider, stored.component)
        val revoked = stored.copy(revokedAt = clock.instant(), revokeReason = reason)
        store.saveGrant(revoked)
        return revoked
    }

    fun expireDue(): Int {
        val now = clock.instant()
        var expired = 0
        for (snapshot in store.listRequests().filter { it.state == RequestState.WAITING }) {
            val request = store.findRequest(snapshot.id) ?: continue
            if (request.state != RequestState.WAITING || request.version != snapshot.version) continue
            if (isExpired(request.createdAt, now)) {
                val expiredRequest = request.copy(state = RequestState.EXPIRED, version = request.version + 1)
                if (store.saveRequestIfVersion(expiredRequest, request.version)) expired++
            } else if (Channel.EMAIL in noticesDue(request.createdAt, now, request.sentChannels)) {
                val noticed = request.copy(sentChannels = request.sentChannels + Channel.EMAIL, version = request.version + 1)
                notices.send(Channel.EMAIL, noticed)
                store.saveRequestIfVersion(noticed, request.version)
            }
        }
        return expired
    }

    private fun replay(
        stored: GrantRequest,
        caller: String,
        provider: String,
        component: String,
        scopes: Set<String>,
    ): GrantRequest {
        if (stored.caller != caller || stored.provider != provider || stored.component != component || stored.scopes != scopes) {
            throw IdempotencyKeyReusedException()
        }
        return if (stored.state == RequestState.PENDING) grant(stored, null, null) else stored
    }

    private fun approve(request: GrantRequest, decidedBy: String, reason: String): GrantRequest {
        val pending = request.copy(state = RequestState.PENDING, version = request.version + 1)
        if (!store.saveRequestIfVersion(pending, request.version)) throw StaleVersionException("decide")
        return grant(pending, decidedBy, reason)
    }

    private fun refuse(request: GrantRequest): GrantRequest {
        val refused = request.copy(state = RequestState.REFUSED, version = request.version + 1)
        if (!store.saveRequestIfVersion(refused, request.version)) throw StaleVersionException("decide")
        return refused
    }

    private fun grant(request: GrantRequest, decidedBy: String?, reason: String?): GrantRequest {
        provider.grantScopes(request.caller, request.provider, request.component, request.scopes)
        store.saveGrant(
            Grant(
                id = request.id,
                caller = request.caller,
                provider = request.provider,
                component = request.component,
                scopes = request.scopes,
                grantedAt = clock.instant(),
                decidedBy = decidedBy,
                reason = reason,
            ),
        )
        val granted = request.copy(state = RequestState.GRANTED, version = request.version + 1)
        store.saveRequest(granted)
        return granted
    }

    private fun storedOutcomeOf(state: RequestState): Decision? =
        when (state) {
            RequestState.GRANTED -> Decision.APPROVE
            RequestState.REFUSED -> Decision.REFUSE
            else -> null
        }

    private fun initialStateOf(outcome: Outcome): RequestState =
        when (outcome) {
            Outcome.GRANTED -> RequestState.PENDING
            Outcome.WAITING -> RequestState.WAITING
            Outcome.REFUSED -> RequestState.REFUSED
        }
}

class OutcomeConflictException(message: String) : IllegalStateException(message)
