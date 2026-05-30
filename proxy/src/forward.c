#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <unistd.h>
#include <netdb.h>
#include <sys/socket.h>
#include <openssl/ssl.h>
#include "forward.h"
#include "keystore.h"
#include "logger.h"

#define OPENAI_HOST "api.openai.com"
#define OPENAI_PORT "443"
#define REQ_BUF     16384 
#define RESP_BUF    65536

/*
 * One SSL_CTX shared across all requests — created once at startup.
 * Scale note: getaddrinfo() does a DNS lookup per request.
 * At high traffic, cache the resolved IP or use a connection pool.
 */
static SSL_CTX *ssl_ctx = NULL;

void forward_init(void) {
    ssl_ctx = SSL_CTX_new(TLS_client_method());
    SSL_CTX_set_default_verify_paths(ssl_ctx);
}

static int tcp_connect(void) {
    struct addrinfo hints, *res;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family   = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;

    if (getaddrinfo(OPENAI_HOST, OPENAI_PORT, &hints, &res) != 0) return -1;

    int fd = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
    if (connect(fd, res->ai_addr, res->ai_addrlen) != 0) {
        close(fd); freeaddrinfo(res); return -1;
    }
    freeaddrinfo(res);
    return fd;
}

static void build_request(const char *in, const char *openai_key, char *out, int out_size) {
    char method[16], path[256];
    sscanf(in, "%15s %255s", method, path);

    const char *body = strstr(in, "\r\n\r\n");
    body = body ? body + 4 : "";

    char content_type[64] = "application/json";
    const char *p = strstr(in, "Content-Type: ");
    if (p) {
        p += strlen("Content-Type: ");
        const char *end = strstr(p, "\r\n");
        if (end && (end - p) < (int)sizeof(content_type) - 1) {
            strncpy(content_type, p, end - p);
            content_type[end - p] = '\0';
        }
    }

    snprintf(out, out_size,
        "%s %s HTTP/1.1\r\n"
        "Host: %s\r\n"
        "Authorization: Bearer %s\r\n"
        "Content-Type: %s\r\n"
        "Content-Length: %zu\r\n"
        "Connection: close\r\n"
        "\r\n"
        "%s",
        method, path, OPENAI_HOST, openai_key, content_type, strlen(body), body);
}

/*
 * Parse token counts from OpenAI's JSON response.
 * We only need three known fields so strstr+sscanf beats a full JSON parser.
 * Returns 1 if usage was found, 0 if not (e.g. error responses).
 */
static int parse_usage(const char *response, int *prompt, int *completion) {
    const char *p;
    *prompt = *completion = 0;

    p = strstr(response, "\"prompt_tokens\":");
    if (p) sscanf(p + 16, "%d", prompt);

    p = strstr(response, "\"completion_tokens\":");
    if (p) sscanf(p + 20, "%d", completion);

    return (*prompt > 0 || *completion > 0) ? 1 : 0;
}

void forward_to_openai(int client_fd, const char *buffer, const char *kage_key) {
    const char *openai_key = getenv("OPENAI_API_KEY");
    if (!openai_key) {
        const char *e = "HTTP/1.1 500 Internal Server Error\r\nContent-Length: 21\r\n\r\nOPENAI_KEY not found\n";
        write(client_fd, e, strlen(e));
        return;
    }

    int tcp_fd = tcp_connect();
    if (tcp_fd < 0) {
        const char *e = "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 15\r\n\r\nConnect failed\n";
        write(client_fd, e, strlen(e));
        return;
    }

    SSL *ssl = SSL_new(ssl_ctx);
    SSL_set_fd(ssl, tcp_fd);
    SSL_set_tlsext_host_name(ssl, OPENAI_HOST);

    if (SSL_connect(ssl) != 1) {
        SSL_free(ssl); close(tcp_fd);
        const char *e = "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 11\r\n\r\nTLS failed\n";
        write(client_fd, e, strlen(e));
        return;
    }

    char request[REQ_BUF];
    build_request(buffer, openai_key, request, sizeof(request));
    SSL_write(ssl, request, (int)strlen(request));

    /* stream to client and accumulate for usage parsing */
    char resp[RESP_BUF];
    char accumulated[RESP_BUF];
    int  acc_len = 0, n;

    while ((n = SSL_read(ssl, resp, sizeof(resp))) > 0) {
        write(client_fd, resp, n);
        if (acc_len + n < (int)sizeof(accumulated) - 1) {
            memcpy(accumulated + acc_len, resp, n);
            acc_len += n;
        }
    }
    accumulated[acc_len] = '\0';

    int prompt = 0, completion = 0;
    if (parse_usage(accumulated, &prompt, &completion)) {
        log_usage(kage_key, prompt, completion);
        keystore_record_usage(kage_key, prompt, completion);
    }

    SSL_shutdown(ssl);
    SSL_free(ssl);
    close(tcp_fd);
}
