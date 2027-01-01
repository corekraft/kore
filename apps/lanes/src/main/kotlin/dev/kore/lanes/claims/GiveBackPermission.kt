package dev.kore.lanes.claims

import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.security.ProductClaim

object GiveBackPermission {
    const val ENVOY_SCOPE = "order-queue"

    fun admits(caller: GateVerdict.Admitted, holder: String?, product: String?): Boolean =
        isHolder(caller, holder) || isEnvoyOf(caller, product)

    private fun isHolder(caller: GateVerdict.Admitted, holder: String?): Boolean =
        holder != null && holder == caller.identity

    private fun isEnvoyOf(caller: GateVerdict.Admitted, product: String?): Boolean {
        if (product == null || ENVOY_SCOPE !in caller.heldScopes) return false
        val claimProduct = caller.productClaim as? ProductClaim.One ?: return false
        return claimProduct.product == product
    }
}
