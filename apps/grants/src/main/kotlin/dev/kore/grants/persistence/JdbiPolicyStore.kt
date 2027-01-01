package dev.kore.grants.persistence

import dev.kore.grants.decisions.NO_POLICY_VERSION
import dev.kore.grants.decisions.Policy
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.decisions.StoredPolicy
import org.jdbi.v3.core.Jdbi

class JdbiPolicyStore(private val jdbi: Jdbi) : PolicyStore {

    override fun put(provider: String, service: String, policy: Policy) {
        jdbi.useHandle<Exception> { handle ->
            handle.createUpdate(UPSERT_POLICY)
                .bind(0, provider)
                .bind(1, service)
                .bind(2, policy.name)
                .execute()
        }
    }

    override fun find(provider: String, service: String): Policy? = stored(provider, service)?.policy

    override fun stored(provider: String, service: String): StoredPolicy? =
        jdbi.withHandle<StoredPolicy?, Exception> { handle ->
            handle.createQuery(SELECT_POLICY)
                .bind(0, provider)
                .bind(1, service)
                .map { rs, _ -> StoredPolicy(policyNamed(rs.getString("policy")), rs.getInt("version")) }
                .findOne()
                .orElse(null)
        }

    override fun putIfVersion(
        provider: String,
        service: String,
        policy: Policy,
        expectedVersion: Int,
    ): StoredPolicy? =
        jdbi.withHandle<StoredPolicy?, Exception> { handle ->
            val version = if (expectedVersion == NO_POLICY_VERSION) {
                handle.createQuery(CREATE_POLICY_IF_ABSENT)
                    .bind(0, provider)
                    .bind(1, service)
                    .bind(2, policy.name)
                    .map { rs, _ -> rs.getInt(1) }
                    .findOne()
                    .orElse(null)
            } else {
                handle.createQuery(UPDATE_POLICY_IF_VERSION)
                    .bind(0, policy.name)
                    .bind(1, provider)
                    .bind(2, service)
                    .bind(3, expectedVersion)
                    .map { rs, _ -> rs.getInt(1) }
                    .findOne()
                    .orElse(null)
            }
            version?.let { StoredPolicy(policy, it) }
        }

    private companion object {
        const val UPSERT_POLICY =
            "INSERT INTO approval_policies (provider, service, policy, version) VALUES (?, ?, ?, 1) " +
                "ON CONFLICT (provider, service) DO UPDATE SET policy = EXCLUDED.policy, version = approval_policies.version + 1"

        const val CREATE_POLICY_IF_ABSENT =
            "INSERT INTO approval_policies (provider, service, policy, version) VALUES (?, ?, ?, 1) " +
                "ON CONFLICT (provider, service) DO NOTHING RETURNING version"

        const val UPDATE_POLICY_IF_VERSION =
            "UPDATE approval_policies SET policy = ?, version = version + 1 " +
                "WHERE provider = ? AND service = ? AND version = ? RETURNING version"

        const val SELECT_POLICY =
            "SELECT policy, version FROM approval_policies WHERE provider = ? AND service = ?"
    }
}

internal fun policyNamed(stored: String): Policy =
    Policy.entries.firstOrNull { it.name == stored }
        ?: error(
            "The approval policy store holds `$stored`, which Grants does not know. " +
                "A stored policy is APPROVE, REVIEW or REFUSE. Set the policy again with put, " +
                "or correct its row in approval_policies, then read it again.",
        )
