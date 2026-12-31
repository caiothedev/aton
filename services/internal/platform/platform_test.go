package platform

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"testing"
)

func TestMetricsRequireTheToken(t *testing.T) {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	ready := func(context.Context) error { return nil }
	t.Setenv("METRICS_PASSWORD", "")
	if err := Serve(t.Context(), "127.0.0.1:0", log, ready); err == nil {
		t.Fatal("started without METRICS_PASSWORD")
	}

	t.Setenv("METRICS_PASSWORD", "secret")
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := listener.Addr().String()
	_ = listener.Close()
	if err := Serve(t.Context(), addr, log, ready); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		path, authorization string
		status              int
	}{
		{"/metrics", "Bearer secret", http.StatusOK},
		{"/metrics", "Bearer other", http.StatusUnauthorized},
		{"/metrics", "", http.StatusUnauthorized},
		{"/readyz", "", http.StatusOK},
	} {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, "http://"+addr+c.path, nil)
		if err != nil {
			t.Fatal(err)
		}
		if c.authorization != "" {
			request.Header.Set("Authorization", c.authorization)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode != c.status {
			t.Errorf("%s with %q: %d", c.path, c.authorization, response.StatusCode)
		}
	}
}
