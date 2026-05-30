CC      = gcc
OPENSSL = $(shell brew --prefix openssl)
CFLAGS  = -Wall -Wextra -I./src -I$(OPENSSL)/include
LDFLAGS = -L$(OPENSSL)/lib -lssl -lcrypto
SRC     = src/main.c src/router.c src/headers.c src/keystore.c src/forward.c src/logger.c
OUT     = build/kage

all: $(OUT)

$(OUT): $(SRC)
	$(CC) $(CFLAGS) -o $(OUT) $(SRC) $(LDFLAGS)

clean:
	rm -f $(OUT)
