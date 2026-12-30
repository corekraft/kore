package dev.kore.lanes.claims

import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.security.ProductClaim
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GiveBackPermissionTest {
    private val holder = "holder-azp/holder-sub"
    private val envoy = "envoy-azp/envoy-sub"
    private val envoyScopes = setOf("order-queue")
    private val makeClaimScopes = setOf("make-claim")

    private fun caller(
        identity: String,
        scopes: Set<String> = makeClaimScopes,
        productClaim: ProductClaim = ProductClaim.Missing,
    ) = GateVerdict.Admitted(identity, productClaim, scopes)

    @Test
    fun `lets the holder of the claim give it back`() {
        val admitted = GiveBackPermission.admits(caller(holder), holder = holder, product = "alpha")

        assertThat(admitted).isTrue()
    }

    @Test
    fun `refuses a second caller with the make-claim scope, who is neither the holder nor an envoy`() {
        val admitted = GiveBackPermission.admits(caller("other-azp/other-sub"), holder = holder, product = "alpha")

        assertThat(admitted).isFalse()
    }

    @Test
    fun `lets the envoy of the product give back the claim of that product`() {
        val admitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.One("alpha")),
            holder = holder,
            product = "alpha",
        )

        assertThat(admitted).isTrue()
    }

    @Test
    fun `refuses the envoy of another product`() {
        val admitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.One("beta")),
            holder = holder,
            product = "alpha",
        )

        assertThat(admitted).isFalse()
    }

    @Test
    fun `refuses an order-queue token that holds no product claim`() {
        val admitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.Missing),
            holder = holder,
            product = "alpha",
        )

        assertThat(admitted).isFalse()
    }

    @Test
    fun `refuses an order-queue token whose product claim is not one string`() {
        val admitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.NotOneString),
            holder = holder,
            product = "alpha",
        )

        assertThat(admitted).isFalse()
    }

    @Test
    fun `refuses a token that names the product without the order-queue scope`() {
        val admitted = GiveBackPermission.admits(
            caller(envoy, makeClaimScopes, ProductClaim.One("alpha")),
            holder = holder,
            product = "alpha",
        )

        assertThat(admitted).isFalse()
    }

    @Test
    fun `refuses the envoy of a claim with no stored product, and lets only its holder give it back`() {
        val envoyAdmitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.One("alpha")),
            holder = holder,
            product = null,
        )
        val holderAdmitted = GiveBackPermission.admits(caller(holder), holder = holder, product = null)

        assertThat(envoyAdmitted).isFalse()
        assertThat(holderAdmitted).isTrue()
    }

    @Test
    fun `lets only the envoy give back a claim with no stored holder`() {
        val envoyAdmitted = GiveBackPermission.admits(
            caller(envoy, envoyScopes, ProductClaim.One("alpha")),
            holder = null,
            product = "alpha",
        )
        val otherAdmitted = GiveBackPermission.admits(caller(holder), holder = null, product = "alpha")

        assertThat(envoyAdmitted).isTrue()
        assertThat(otherAdmitted).isFalse()
    }
}
