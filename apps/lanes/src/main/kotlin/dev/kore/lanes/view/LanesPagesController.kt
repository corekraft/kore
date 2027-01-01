package dev.kore.lanes.view

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.SecurityConfiguration
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Controller
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.util.HtmlUtils
import org.springframework.web.util.UriUtils
import java.net.URI
import java.nio.charset.StandardCharsets
import java.security.Principal

@Controller
class LanesPagesController(
    private val catalog: ProductCatalog,
    private val flags: FlagSource,
    private val lines: LineDrawing,
    private val productPage: ProductPageDrawing,
) {
    @GetMapping("/lanes")
    fun index(principal: Principal?): ResponseEntity<*> {
        if (!viewIsOn()) return ResponseEntity.notFound().build<Any>()
        if (principal == null) return signInRedirect()
        val products = catalog.products()
        val drawn = lines.linesOf(products)
        val items = products.map { product ->
            "<li><a href=\"/lanes/${UriUtils.encodePathSegment(product, StandardCharsets.UTF_8)}\">" +
                "${HtmlUtils.htmlEscape(product)}</a>${drawn.getValue(product)}</li>"
        }
        return page("Lanes", "<ul>${items.joinToString("")}</ul>")
    }

    @GetMapping("/lanes/{product}")
    fun product(@PathVariable product: String, principal: Principal?): ResponseEntity<*> {
        if (!viewIsOn()) return ResponseEntity.notFound().build<Any>()
        if (principal == null) return signInRedirect()
        if (product !in catalog.products()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(
                ErrorBody(
                    code = "product-unknown",
                    message = "No product named `$product` is on the lanes view.",
                    next = "Run `GET /lanes` to see the product names.",
                ),
            )
        }
        return page("Lanes: ${HtmlUtils.htmlEscape(product)}", productPage.render(product))
    }

    private fun viewIsOn(): Boolean = isOn("lanes-view", flags)

    private fun signInRedirect(): ResponseEntity<Any> =
        ResponseEntity.status(HttpStatus.FOUND).location(URI.create(SecurityConfiguration.SIGN_IN_PATH)).build()

    private fun page(title: String, content: String): ResponseEntity<String> {
        val body = "<!doctype html><html><head><title>$title</title><style>${LineStyle.css}</style></head>" +
            "<body><h1>$title</h1>$content</body></html>"
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(body)
    }

    companion object {
        const val FLAG: String = "lanes-view"
    }
}
