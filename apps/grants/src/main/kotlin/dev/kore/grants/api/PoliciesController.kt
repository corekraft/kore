package dev.kore.grants.api

import dev.kore.grants.approvers.ApprovalRights
import dev.kore.grants.approvers.Approvers
import dev.kore.grants.audit.AuditLog
import dev.kore.grants.audit.auditValue
import dev.kore.grants.caller.CALLER_ATTRIBUTE
import dev.kore.grants.caller.Caller
import dev.kore.grants.decisions.NO_POLICY_VERSION
import dev.kore.grants.decisions.Policy
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.decisions.StoredPolicy
import dev.kore.grants.decisions.effective
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestAttribute
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/v1/approval-policies/{provider}/{service}")
class PoliciesController(
    private val policies: PolicyStore,
    private val rights: ApprovalRights = ApprovalRights(Approvers(emptyMap())),
    private val audit: AuditLog = AuditLog.DISCARD,
) {
    @GetMapping
    fun read(
        @PathVariable provider: String,
        @PathVariable service: String,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): ResponseEntity<ApprovalPolicyView> {
        if (caller != null && !rights.mayReadPolicy(caller, provider)) {
            throw forbidden(
                caller,
                provider,
                "read",
                "Send the call with a token of an approver of `$provider`, listed in grants.providers.$provider.approvers.",
            )
        }
        val own = policies.stored(provider, service)
        val version = own?.version ?: NO_POLICY_VERSION
        val policy = effective(own?.policy, policies.find(provider, DEFAULT_SERVICE))
        return ResponseEntity.ok().eTag("\"$version\"").body(ApprovalPolicyView.of(policy, version))
    }

    @PutMapping
    fun put(
        @PathVariable provider: String,
        @PathVariable service: String,
        @RequestHeader("If-Match") ifMatch: String,
        @RequestBody body: ApprovalPolicyInput,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): ApprovalPolicyView {
        if (caller != null && !rights.mayPutPolicy(caller, provider)) {
            throw forbidden(
                caller,
                provider,
                "set",
                "Send the call with a token of a person in grants.providers.$provider.approvers.persons.",
            )
        }
        val expectedVersion = versionIn(ifMatch)
        val policy = policyNamed(body.policy)
        val stored = policies.putIfVersion(provider, service, policy, expectedVersion)
            ?: throw staleVersion(provider, service, expectedVersion)
        caller?.let {
            audit.record(
                "policy caller=${auditValue(it.id)} provider=${auditValue(provider)} service=${auditValue(service)} policy=${policy.name.lowercase()}",
            )
        }
        return ApprovalPolicyView.of(stored)
    }

    private fun forbidden(caller: Caller, provider: String, action: String, fix: String): ApiException =
        ApiException(
            HttpStatus.FORBIDDEN,
            "The caller `${caller.id}` may not $action the approval policies of the provider `$provider`. Only a person approver of `$provider` sets a policy, and an approver of `$provider` reads one.",
            fix,
        )

    private fun versionIn(ifMatch: String): Int =
        ifMatch.trim().removeSurrounding("\"").toIntOrNull()
            ?: throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The If-Match header `$ifMatch` holds no version.",
                "Send If-Match with the ETag that read returns, such as \"0\" for a new policy.",
            )

    private fun policyNamed(name: String?): Policy {
        if (name == null) {
            throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The body holds no policy. The body names the policy to set.",
                "Send the body {\"policy\":\"review\"}, using approve, review or refuse.",
            )
        }
        return Policy.entries.firstOrNull { it.name.lowercase() == name }
            ?: throw ApiException(
                HttpStatus.BAD_REQUEST,
                "No policy named `$name`. A policy is approve, review or refuse.",
                "Send the body {\"policy\":\"approve\"}, {\"policy\":\"review\"} or {\"policy\":\"refuse\"}.",
            )
    }

    private fun staleVersion(provider: String, service: String, expectedVersion: Int): ApiException {
        val current = policies.stored(provider, service)?.version ?: NO_POLICY_VERSION
        return ApiException(
            HttpStatus.PRECONDITION_FAILED,
            "The If-Match version `$expectedVersion` is not the current version `$current` of the approval policy of `$provider` for `$service`. Nothing changed.",
            "Read the approval policy again, then send put with the ETag that the read returns.",
            retryable = true,
        )
    }

    private companion object {
        const val DEFAULT_SERVICE = "*"
    }
}

data class ApprovalPolicyInput(val policy: String?)

data class ApprovalPolicyView(val policy: String, val version: Int) {
    companion object {
        fun of(policy: Policy, version: Int): ApprovalPolicyView =
            ApprovalPolicyView(policy.name.lowercase(), version)

        fun of(stored: StoredPolicy): ApprovalPolicyView = of(stored.policy, stored.version)
    }
}
