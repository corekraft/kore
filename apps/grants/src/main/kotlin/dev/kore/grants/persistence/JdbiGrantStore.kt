package dev.kore.grants.persistence

import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.service.Grant
import dev.kore.grants.service.GrantRequest
import dev.kore.grants.service.GrantStore
import dev.kore.grants.service.RequestState
import org.jdbi.v3.core.Handle
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.argument.Argument
import org.jdbi.v3.core.statement.Query
import org.jdbi.v3.core.statement.Update
import java.sql.ResultSet
import java.sql.Timestamp

class JdbiGrantStore(private val jdbi: Jdbi) : GrantStore {

    override fun saveRequest(request: GrantRequest) {
        update(UPSERT_REQUEST) { handle, ps ->
            ps.bind(0, request.id)
            ps.bindRequestFields(handle, request, firstIndex = 1)
        }
    }

    override fun saveRequestIfVersion(request: GrantRequest, expectedVersion: Int): Boolean =
        update(UPDATE_REQUEST_IF_VERSION) { handle, ps ->
            ps.bindRequestFields(handle, request, firstIndex = 0)
            ps.bind(9, request.id)
            ps.bind(10, expectedVersion)
        } == 1

    override fun findRequest(id: String): GrantRequest? =
        select("$SELECT_REQUEST WHERE id = ?", { it.toRequest() }) { bind(0, id) }.singleOrNull()

    override fun listRequests(): List<GrantRequest> =
        select("$SELECT_REQUEST ORDER BY created_at, id", { it.toRequest() })

    override fun bindKey(key: String, requestId: String) {
        val updated = update("UPDATE grant_requests SET idempotency_key = ? WHERE id = ?") { _, ps ->
            ps.bind(0, key)
            ps.bind(1, requestId)
        }
        check(updated == 1) {
            "No grant request has id $requestId, so its idempotency key cannot be bound. Save the request with saveRequest before you bind its key."
        }
    }

    override fun findRequestByKey(key: String): GrantRequest? =
        select("$SELECT_REQUEST WHERE idempotency_key = ?", { it.toRequest() }) { bind(0, key) }.singleOrNull()

    override fun saveGrant(grant: Grant) {
        update(UPSERT_GRANT) { handle, ps ->
            ps.bind(0, grant.id)
            ps.bind(1, grant.caller)
            ps.bind(2, grant.provider)
            ps.bind(3, grant.component)
            ps.bindTextArray(4, handle, grant.scopes)
            ps.bind(5, Timestamp.from(grant.grantedAt))
            ps.bind(6, grant.decidedBy)
            ps.bind(7, grant.reason)
            ps.bindByType(8, grant.revokedAt?.let(Timestamp::from), Timestamp::class.java)
            ps.bind(9, grant.revokeReason)
        }
    }

    override fun findGrant(id: String): Grant? =
        select("$SELECT_GRANT WHERE id = ?", { it.toGrant() }) { bind(0, id) }.singleOrNull()

    override fun removeGrant(id: String) {
        update("DELETE FROM grants WHERE id = ?") { _, ps -> ps.bind(0, id) }
    }

    private fun Update.bindRequestFields(handle: Handle, request: GrantRequest, firstIndex: Int) {
        var index = firstIndex
        bind(index++, request.caller)
        bind(index++, request.provider)
        bind(index++, request.component)
        bindTextArray(index++, handle, request.scopes)
        bind(index++, request.state.name)
        bind(index++, Timestamp.from(request.createdAt))
        bind(index++, Timestamp.from(request.expiresAt))
        bind(index++, request.version)
        bindTextArray(index, handle, request.sentChannels.map { it.name })
    }

    private fun Update.bindTextArray(index: Int, handle: Handle, values: Collection<String>) {
        val array = handle.connection.createArrayOf("text", values.toTypedArray())
        bind(index, Argument { position, statement, _ -> statement.setArray(position, array) })
    }

    private fun update(sql: String, prepare: (Handle, Update) -> Unit): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createUpdate(sql).also { prepare(handle, it) }.execute()
        }

    private fun <T> select(sql: String, read: (ResultSet) -> T, prepare: Query.() -> Unit = {}): List<T> =
        jdbi.withHandle<List<T>, Exception> { handle ->
            handle.createQuery(sql).apply(prepare).map { rs, _ -> read(rs) }.list()
        }

    private fun ResultSet.toRequest(): GrantRequest =
        GrantRequest(
            id = getString("id"),
            caller = getString("caller"),
            provider = getString("provider"),
            component = getString("component"),
            scopes = textArray("scopes"),
            state = RequestState.valueOf(getString("state")),
            createdAt = getTimestamp("created_at").toInstant(),
            expiresAt = getTimestamp("expires_at").toInstant(),
            version = getInt("version"),
            sentChannels = textArray("sent_channels").map { Channel.valueOf(it) }.toSet(),
        )

    private fun ResultSet.toGrant(): Grant =
        Grant(
            id = getString("id"),
            caller = getString("caller"),
            provider = getString("provider"),
            component = getString("component"),
            scopes = textArray("scopes"),
            grantedAt = getTimestamp("granted_at").toInstant(),
            decidedBy = getString("decided_by"),
            reason = getString("reason"),
            revokedAt = getTimestamp("revoked_at")?.toInstant(),
            revokeReason = getString("revoke_reason"),
        )

    private fun ResultSet.textArray(column: String): Set<String> =
        (getArray(column).array as Array<*>).map { it as String }.toSet()

    private companion object {
        const val UPSERT_REQUEST =
            "INSERT INTO grant_requests (id, caller, provider, component, scopes, state, created_at, expires_at, version, sent_channels) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                "ON CONFLICT (id) DO UPDATE SET caller = EXCLUDED.caller, provider = EXCLUDED.provider, " +
                "component = EXCLUDED.component, scopes = EXCLUDED.scopes, state = EXCLUDED.state, " +
                "created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at, version = EXCLUDED.version, " +
                "sent_channels = EXCLUDED.sent_channels"

        const val UPDATE_REQUEST_IF_VERSION =
            "UPDATE grant_requests SET caller = ?, provider = ?, component = ?, scopes = ?, state = ?, " +
                "created_at = ?, expires_at = ?, version = ?, sent_channels = ? WHERE id = ? AND version = ?"

        const val UPSERT_GRANT =
            "INSERT INTO grants (id, caller, provider, component, scopes, granted_at, decided_by, reason, revoked_at, revoke_reason) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                "ON CONFLICT (id) DO UPDATE SET caller = EXCLUDED.caller, provider = EXCLUDED.provider, " +
                "component = EXCLUDED.component, scopes = EXCLUDED.scopes, granted_at = EXCLUDED.granted_at, " +
                "decided_by = EXCLUDED.decided_by, reason = EXCLUDED.reason, revoked_at = EXCLUDED.revoked_at, " +
                "revoke_reason = EXCLUDED.revoke_reason"

        const val SELECT_REQUEST =
            "SELECT id, caller, provider, component, scopes, state, created_at, expires_at, version, sent_channels FROM grant_requests"

        const val SELECT_GRANT =
            "SELECT id, caller, provider, component, scopes, granted_at, decided_by, reason, revoked_at, revoke_reason FROM grants"
    }
}
