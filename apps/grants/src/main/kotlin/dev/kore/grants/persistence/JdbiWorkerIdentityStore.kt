package dev.kore.grants.persistence

import dev.kore.grants.worker.WorkerIdentity
import dev.kore.grants.worker.WorkerIdentityRequest
import dev.kore.grants.worker.WorkerIdentityStore
import org.jdbi.v3.core.Handle
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.argument.Argument
import org.jdbi.v3.core.statement.Query
import org.jdbi.v3.core.statement.Update
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

private const val SELECT_IDENTITY =
    "SELECT id, sandbox_id, suborg, product, lane, idea, requested_by, role, egress, secrets, expires_at, issued_at, " +
        "issued_by_generation, revoked_at FROM worker_identities"

class JdbiWorkerIdentityStore(private val jdbi: Jdbi) : WorkerIdentityStore {

    override fun insertIfNoSandbox(identity: WorkerIdentity): Boolean {
        val request = identity.request
        val inserted = update(INSERT_IDENTITY) { handle, ps ->
            ps.bind(0, identity.workerIdentityId)
            ps.bind(1, request.sandboxId)
            ps.bind(2, request.suborg)
            ps.bind(3, request.product)
            ps.bind(4, request.lane)
            ps.bind(5, request.idea)
            ps.bind(6, request.requestedBy)
            ps.bindByType(7, request.role, String::class.java)
            ps.bindTextArray(8, handle, request.egress)
            ps.bindTextArray(9, handle, request.secrets)
            ps.bind(10, Timestamp.from(request.expiresAt))
            ps.bind(11, Timestamp.from(identity.issuedAt))
            ps.bind(12, identity.issuedByGeneration)
        }
        return inserted == 1
    }

    override fun findBySandbox(sandboxId: String): WorkerIdentity? =
        select("$SELECT_IDENTITY WHERE sandbox_id = ?") { bind(0, sandboxId) }.singleOrNull()

    override fun findById(workerIdentityId: String): WorkerIdentity? =
        select("$SELECT_IDENTITY WHERE id = ?") { bind(0, workerIdentityId) }.singleOrNull()

    override fun nextGeneration(): Long =
        jdbi.withHandle<Long, Exception> { handle ->
            handle.createQuery("SELECT nextval('worker_identity_generation')").mapTo(Long::class.java).one()
        }

    override fun revoke(workerIdentityId: String, at: Instant) {
        update(REVOKE_IDENTITY) { _, ps ->
            ps.bind(0, Timestamp.from(at))
            ps.bind(1, workerIdentityId)
        }
    }

    private fun Update.bindTextArray(index: Int, handle: Handle, values: Collection<String>) {
        val array = handle.connection.createArrayOf("text", values.sorted().toTypedArray())
        bind(index, Argument { position, statement, _ -> statement.setArray(position, array) })
    }

    private fun update(sql: String, prepare: (Handle, Update) -> Unit): Int =
        jdbi.withHandle<Int, Exception> { handle ->
            handle.createUpdate(sql).also { prepare(handle, it) }.execute()
        }

    private fun select(sql: String, prepare: Query.() -> Unit): List<WorkerIdentity> =
        jdbi.withHandle<List<WorkerIdentity>, Exception> { handle ->
            handle.createQuery(sql).apply(prepare).map { rs, _ -> rs.toIdentity() }.list()
        }

    private fun ResultSet.toIdentity(): WorkerIdentity =
        WorkerIdentity(
            workerIdentityId = getString("id"),
            request = WorkerIdentityRequest(
                sandboxId = getString("sandbox_id"),
                suborg = getString("suborg"),
                product = getString("product"),
                lane = getString("lane"),
                idea = getString("idea"),
                requestedBy = getString("requested_by"),
                role = getString("role"),
                egress = textArray("egress"),
                secrets = textArray("secrets"),
                expiresAt = getTimestamp("expires_at").toInstant(),
            ),
            issuedAt = getTimestamp("issued_at").toInstant(),
            issuedByGeneration = getLong("issued_by_generation"),
            revokedAt = getTimestamp("revoked_at")?.toInstant(),
        )

    private fun ResultSet.textArray(column: String): Set<String> =
        (getArray(column).array as Array<*>).map { it as String }.toSet()

    private companion object {
        const val INSERT_IDENTITY =
            "INSERT INTO worker_identities (id, sandbox_id, suborg, product, lane, idea, requested_by, role, egress, secrets, " +
                "expires_at, issued_at, issued_by_generation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                "ON CONFLICT (sandbox_id) DO NOTHING"

        const val REVOKE_IDENTITY =
            "UPDATE worker_identities SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?"
    }
}
