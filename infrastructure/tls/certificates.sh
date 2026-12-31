#!/bin/sh
# Cria uma autoridade certificadora local e um certificado para cada servidor da pilha.
# Roda a cada subida e só emite o que falta, está perto de vencer ou é de outra
# autoridade. A chave da autoridade nunca sai do volume `authority`; cada serviço recebe
# só o próprio certificado.
set -eu
umask 077

AUTHORITY=/authority
CA_DAYS=3650
SERVER_DAYS=397
# Em segundos: 60 dias.
RENEW_BEFORE=5184000

fresh() { openssl x509 -checkend "$RENEW_BEFORE" -noout -in "$1" >/dev/null 2>&1; }

work="$AUTHORITY/work"
rm -rf "$work"
mkdir "$work"
trap 'rm -rf "$work"' EXIT

if ! fresh "$AUTHORITY/ca.crt"; then
    openssl req -x509 -nodes -days "$CA_DAYS" -subj "/CN=Aton local CA" \
        -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 \
        -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
        -addext "keyUsage=critical,keyCertSign,cRLSign" \
        -keyout "$work/ca.key" -out "$work/ca.crt" 2>/dev/null
    mv "$work/ca.key" "$AUTHORITY/ca.key"
    mv "$work/ca.crt" "$AUTHORITY/ca.crt"
    echo "autoridade criada"
fi

# O certificado da autoridade é público. Trocado de uma vez, para ninguém ler a metade.
publish_ca() {
    cp "$AUTHORITY/ca.crt" "$1/ca.crt.new"
    chmod 644 "$1/ca.crt.new"
    mv "$1/ca.crt.new" "$1/ca.crt"
}

# issue <serviço> <uid com que ele roda>
issue() {
    directory="/tls/$1"
    chmod 755 "$directory"
    publish_ca "$directory"
    if fresh "$directory/server.crt" &&
        openssl verify -CAfile "$AUTHORITY/ca.crt" "$directory/server.crt" >/dev/null 2>&1; then
        return
    fi
    cat >"$work/extensions" <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
subjectAltName=DNS:$1,DNS:localhost,IP:127.0.0.1
EOF
    openssl req -new -nodes -subj "/CN=$1" \
        -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 \
        -keyout "$work/server.key" -out "$work/server.csr" 2>/dev/null
    openssl x509 -req -days "$SERVER_DAYS" -in "$work/server.csr" \
        -CA "$AUTHORITY/ca.crt" -CAkey "$AUTHORITY/ca.key" \
        -set_serial "0x$(openssl rand -hex 16)" \
        -extfile "$work/extensions" -out "$work/server.crt" 2>/dev/null
    # Copia antes de trocar o dono: depois disso, nem este script lê a chave.
    cp "$work/server.key" "$directory/server.key.new"
    cp "$work/server.crt" "$directory/server.crt.new"
    chmod 644 "$directory/server.crt.new"
    chown "$2:$2" "$directory/server.key.new"
    mv -f "$directory/server.key.new" "$directory/server.key"
    mv -f "$directory/server.crt.new" "$directory/server.crt"
    echo "$1: certificado emitido; se o serviço já estava no ar, reinicie-o"
}

chmod 755 /ca
publish_ca /ca
issue timescaledb 70
issue redpanda 101
issue emqx 1000
issue api 65532
issue https 65532
