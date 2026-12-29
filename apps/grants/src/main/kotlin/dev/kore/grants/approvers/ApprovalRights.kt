package dev.kore.grants.approvers

import dev.kore.grants.caller.Caller
import dev.kore.grants.caller.CallerKind

class ApprovalRights(private val approvers: Approvers) {
    fun mayDecide(caller: Caller, provider: String, requester: String): Boolean =
        isApprover(caller, provider) && caller.id != requester

    fun mayRevoke(caller: Caller, provider: String, grantCaller: String): Boolean =
        isApprover(caller, provider) || caller.id == grantCaller

    fun mayRead(caller: Caller, provider: String, requester: String): Boolean =
        isApprover(caller, provider) || caller.id == requester

    fun mayRemove(caller: Caller, requester: String): Boolean =
        caller.id == requester

    fun mayReadPolicy(caller: Caller, provider: String): Boolean =
        isApprover(caller, provider)

    fun mayPutPolicy(caller: Caller, provider: String): Boolean =
        caller.kind == CallerKind.PERSON && approvers.isPersonApprover(provider, caller.id)

    fun isApprover(caller: Caller, provider: String): Boolean =
        when (caller.kind) {
            CallerKind.PERSON -> approvers.isPersonApprover(provider, caller.id)
            CallerKind.WORKLOAD -> approvers.isClientApprover(provider, caller.id)
        }
}
