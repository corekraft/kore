package dev.kore.credentialprovider

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

internal const val ATESPACE = "atespace-one"
internal const val URI = "ate-secret://kore/acme/payments"
internal val NOW: Instant = Instant.parse("2026-12-22T10:00:00Z")

internal fun actorOf(sandboxId: String) = "spiffe://substrate-actor.local/actor/$ATESPACE/sandbox-$sandboxId"

internal fun identity(
    sandboxId: String,
    suborg: String = "acme",
    secretNames: Set<String> = setOf("payments"),
    endsAt: Instant = NOW.plusSeconds(3600),
    state: IdentityState = IdentityState.ACTIVE,
) = WorkerIdentity(
    workerIdentityId = "worker-$sandboxId",
    suborg = suborg,
    secretNames = secretNames,
    endsAt = endsAt,
    state = state,
)

internal fun freshSecret(): String = "made-up-${UUID.randomUUID()}"

internal class FakeGrants(vararg identities: Pair<String, WorkerIdentity>) : WorkerGrants {
    val identities = mutableMapOf(*identities)
    var failure: RuntimeException? = null

    val asked = mutableListOf<String>()

    override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity? {
        asked += sandboxId
        failure?.let { throw it }
        return identities[sandboxId]
    }

    fun revoke(sandboxId: String) {
        identities[sandboxId] = identities.getValue(sandboxId).copy(state = IdentityState.REVOKED)
    }
}

internal class FakeStore(private val values: Map<Pair<String, String>, ByteArray> = emptyMap()) : SecretStore {
    val reads = mutableListOf<Pair<String, String>>()
    var failure: RuntimeException? = null

    override fun read(suborg: String, grantName: String, deadline: Deadline): ByteArray? {
        reads += suborg to grantName
        failure?.let { throw it }
        return values[suborg to grantName]
    }
}

internal fun storeHolding(secret: String) = FakeStore(mapOf(("acme" to "payments") to secret.toByteArray()))

internal fun providerOver(
    grants: WorkerGrants,
    store: SecretStore,
    lines: MutableList<String>,
    now: Instant = NOW,
) = CredentialProvider(grants, store, ATESPACE, Clock.fixed(now, ZoneOffset.UTC)) { lines.add(it) }
