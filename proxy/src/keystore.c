#include <string.h>
#include <time.h>
#include "keystore.h"

/*
 * Hash table with linear probing.
 * TABLE_SIZE must stay above 2x the number of keys (load factor < 0.5)
 * to keep probe chains short. 256 slots = comfortable up to ~120 keys.
 *
 * Scale note: not thread-safe. req_count++ is a race condition once we
 * add concurrency. Will be replaced with atomic increments or Redis.
 */

#define TABLE_SIZE  256
#define RATE_WINDOW 60   /* seconds per rate limit window */
#define KEY_MAX     128

typedef struct {
    char   key[KEY_MAX];
    int    rate_limit;
    int    req_count;
    time_t window_start;
    int    occupied;
} KeyEntry;

static KeyEntry table[TABLE_SIZE];

static unsigned int hash(const char *key) {
    unsigned int h = 5381;
    while (*key) h = h * 33 + (unsigned char)*key++;
    return h % TABLE_SIZE;
}

void keystore_init(void) {
    memset(table, 0, sizeof(table));
}

void keystore_add(const char *key, int requests_per_minute) {
    unsigned int i = hash(key);
    while (table[i].occupied && strcmp(table[i].key, key) != 0)
        i = (i + 1) % TABLE_SIZE;

    strncpy(table[i].key, key, KEY_MAX - 1);
    table[i].rate_limit   = requests_per_minute;
    table[i].req_count    = 0;
    table[i].window_start = time(NULL);
    table[i].occupied     = 1;
}

KeyStatus keystore_check(const char *key) {
    unsigned int i = hash(key);
    int probes = 0;

    while (probes < TABLE_SIZE) {
        if (!table[i].occupied) return KEY_INVALID;

        if (strcmp(table[i].key, key) == 0) {
            time_t now = time(NULL);
            if (now - table[i].window_start >= RATE_WINDOW) {
                table[i].req_count    = 0;
                table[i].window_start = now;
            }
            if (table[i].req_count >= table[i].rate_limit) return KEY_RATE_LIMITED;
            table[i].req_count++;
            return KEY_OK;
        }

        i = (i + 1) % TABLE_SIZE;
        probes++;
    }
    return KEY_INVALID;
}
