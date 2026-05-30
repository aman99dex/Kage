#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include "router.h"
#include "headers.h"
#include "keystore.h"

#define KEY_SIZE 128

static void send_response(int fd, const char *response) {
    write(fd, response, strlen(response));
}

void handle_request(int client_sockfd, char *buffer) {
    char method[16], path[256];
    sscanf(buffer, "%15s %255s", method, path);

    printf("[%s] %s\n", method, path);

    if (strcmp(path, "/health") == 0) {
        send_response(client_sockfd, "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK");

    } else if (strcmp(method, "POST") == 0 && strcmp(path, "/v1/chat/completions") == 0) {
        char key[KEY_SIZE];
        if (!get_auth_key(buffer, key, sizeof(key))) {
            send_response(client_sockfd, "HTTP/1.1 401 Unauthorized\r\nContent-Length: 12\r\n\r\nUnauthorized");
            return;
        }

        KeyStatus status = keystore_check(key);
        if (status == KEY_INVALID) {
            send_response(client_sockfd, "HTTP/1.1 401 Unauthorized\r\nContent-Length: 12\r\n\r\nUnauthorized");
            return;
        }
        if (status == KEY_RATE_LIMITED) {
            send_response(client_sockfd, "HTTP/1.1 429 Too Many Requests\r\nContent-Length: 19\r\n\r\nRate limit exceeded");
            return;
        }

        printf("[key:ok] %s\n", key);
        send_response(client_sockfd, "HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\nTODO");

    } else {
        send_response(client_sockfd, "HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\n\r\nNot Found");
    }
}
