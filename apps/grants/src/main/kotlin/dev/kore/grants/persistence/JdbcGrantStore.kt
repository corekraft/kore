package dev.kore.grants.persistence

import dev.kore.grants.lifecycle.Channel
import dev.kore.grants.service.Grant
import dev.kore.grants.service.GrantRequest
import dev.kore.grants.service.GrantStore
import dev.kore.grants.service.RequestState
import java.sql.Connection
import java.sql.PreparedStatement
import java.sql.ResultSet
import java.sql.Timestamp
import javax.sql.DataSource

class JdbcGrantStore(private val dataSource: DataSource) : GrantStore {

    override fun saveRequest(request: GrantRequest) {
        execute(UPSERT_REQUEST) { conn, ps ->
            ps.setString(1, request.id)
            bindRequestFields(conn, ps, request, firstIndex = 2)
            ps.executeUpdate()
        }
    }

    override fun saveRequestIfVersion(request: GrantRequest, expectedVersion: Int): Boolean =
        execute(UPDATE_REQUEST_IF_VERSION) { conn, ps ->
            bindRequestFields(conn, ps, request, firstIndex = 1)
            ps.setString(10, request.id)
            ps.setInt(11, expectedVersion)
            ps.executeUpdate() == 1
        }

    override fun findRequest(id: String): GrantRequest? =
        query("$SELECT_REQUEST WHERE id = ?", { it.setString(1, id) }, { it.toRequest() }).singleOrNull()

    override fun listRequests(): List<GrantRequest> =
        query("$SELECT_REQUEST ORDER BY created_at, id", {}, { it.toRequest() })

    override fun bindKey(key: String, requestId: String) {
        val updated = execute("UPDATE grant_requests SET idempotency_key = ? WHERE id = ?") { _, ps ->
            ps.setString(1, key)
            ps.setString(2, requestId)
            ps.executeUpdate()
        }
        check(updated == 1) {
            "No grant request has id $requestId, so its idempotency key cannot be bound. Save the request with saveRequest before you bind its key."
        }
    }

    override fun findRequestByKey(key: String): GrantRequest? =
        query("$SELECT_REQUEST WHERE idempotency_key = ?", { it.setString(1, key) }, { it.toRequest() }).singleOrNull()

    override fun saveGrant(grant: Grant) {
        execute(UPSERT_GRANT) { conn, ps ->
            ps.setString(1, grant.id)
            ps.setString(2, grant.caller)
            ps.setString(3, grant.provider)
            ps.setString(4, grant.component)
            ps.setArray(5, conn.createArrayOf("text", grant.scopes.toTypedArray()))
            ps.setTimestamp(6, Timestamp.from(grant.grantedAt))
            ps.setString(7, grant.decidedBy)
            ps.setString(8, grant.reason)
            ps.setTimestamp(9, grant.revokedAt?.let(Timestamp::from))
            ps.setString(10, grant.revokeReason)
            ps.executeUpdate()
        }
    }

    override fun findGrant(id: String): Grant? =
        query("$SELECT_GRANT WHERE id = ?", { it.setString(1, id) }, { it.toGrant() }).singleOrNull()

    override fun removeGrant(id: String) {
        execute("DELETE FROM grants WHERE id = ?") { _, ps ->
            ps.setString(1, id)
            ps.executeUpdate()
        }
    }

    private fun bindRequestFields(conn: Connection, ps: PreparedStatement, request: GrantRequest, firstIndex: Int) {
        var index = firstIndex
        ps.setString(index++, request.caller)
        ps.setString(index++, request.provider)
        ps.setString(index++, request.component)
        ps.setArray(index++, conn.createArrayOf("text", request.scopes.toTypedArray()))
        ps.setString(index++, request.state.name)
        ps.setTimestamp(index++, Timestamp.from(request.createdAt))
        ps.setTimestamp(index++, Timestamp.from(request.expiresAt))
        ps.setInt(index++, request.version)
        ps.setArray(index, conn.createArrayOf("text", request.sentChannels.map { it.name }.toTypedArray()))
    }

    private fun <T> execute(sql: String, statement: (Connection, PreparedStatement) -> T): T =
        dataSource.connection.use { conn ->
            conn.prepareStatement(sql).use { ps -> statement(conn, ps) }
        }

    private fun <T> query(sql: String, bind: (PreparedStatement) -> Unit, map: (ResultSet) -> T): List<T> =
        dataSource.connection.use { conn ->
            conn.prepareStatement(sql).use { ps ->
                bind(ps)
                ps.executeQuery().use { rs ->
                    buildList { while (rs.next()) add(map(rs)) }
                }
            }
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
