#ifndef KEYSTORE_H
#define KEYSTORE_H

typedef enum {
    KEY_OK = 0,
    KEY_INVALID,
    KEY_RATE_LIMITED
} KeyStatus;

void      keystore_init(void);
void      keystore_add(const char *key, int requests_per_minute);
KeyStatus keystore_check(const char *key);

#endif
