#include <string.h>
#include "headers.h"

#define AUTH_PREFIX "Authorization: Bearer "

/*
 * Finds "Authorization: Bearer <key>" in the raw HTTP request buffer.
 * Copies the key into `out`. Returns 1 on success, 0 if not found.
 *
 * We pass `out` in rather than using a static buffer so this function
 * is safe to call from multiple threads later.
 */
int get_auth_key(const char *buffer, char *out, int out_size) {
    const char *start = strstr(buffer, AUTH_PREFIX);
    if (!start) return 0;

    start += strlen(AUTH_PREFIX);

    const char *end = strstr(start, "\r\n");
    if (!end) return 0;

    int len = (int)(end - start);
    if (len <= 0 || len >= out_size) return 0;

    memcpy(out, start, len);
    out[len] = '\0';
    return 1;
}
