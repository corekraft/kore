package dev.kore.flagger.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders

class RoleHeaderTest : ApiTest() {
    @Test
    fun `a role header on a reader key grants no write`() {
        val result = mockMvc.perform(
            MockMvcRequestBuilders.put("/api/v1/apps/$app/flags/screen")
                .header("Authorization", "Bearer $READER_KEY")
                .header("X-Role", "platform-agent")
                .header("Idempotency-Key", "role-header-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"),
        ).andReturn()

        assertEquals(403, result.response.status)
        assertEquals("ROLE_REFUSED", result.code())
    }
}
