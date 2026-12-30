package main

import (
	"errors"
	"fmt"
	"golang.org/x/sys/windows/registry"
	"strings"
)

func registerWindows(path string, remove bool) error {
	keyPath := `Software\Google\Chrome\NativeMessagingHosts\` + host
	const access = registry.QUERY_VALUE | registry.SET_VALUE | registry.WOW64_64KEY
	key, err := registry.OpenKey(registry.CURRENT_USER, keyPath, access)
	if errors.Is(err, registry.ErrNotExist) {
		if remove {
			return nil
		}
		key, _, err = registry.CreateKey(registry.CURRENT_USER, keyPath, access)
	}
	if err != nil {
		return err
	}
	defer key.Close()
	current, _, err := key.GetStringValue("")
	if err != nil && !errors.Is(err, registry.ErrNotExist) {
		return err
	}
	if current != "" && !strings.EqualFold(current, path) {
		return fmt.Errorf("another native host is registered at %s", current)
	}
	if remove {
		if current == "" {
			return nil
		}
		return key.DeleteValue("")
	}
	return key.SetStringValue("", path)
}
