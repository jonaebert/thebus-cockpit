"""Zeigt die zentralen Einstellungen in einem eigenen Fenster.

OpenDeck kann von der Plugin-Verwaltung aus kein Fenster öffnen. OpenDeck braucht unter Linux aber
selbst GTK und WebKitGTK, deshalb genügt hier das ohnehin vorhandene Python ohne Zusatzpakete.
Die Adresse kommt über die Standardeingabe, damit sie nicht in der Prozessliste steht. Endet das Plugin, reißt die Standardeingabe ab und das Fenster schließt sich.
"""

import ctypes
import os
import sys
import threading

# Mit manchen Grafiktreibern bleibt das Fenster sonst leer.
os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")

CALLBACK = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p)


def load(*names):
    for name in names:
        try:
            return ctypes.CDLL(name, mode=ctypes.RTLD_GLOBAL)
        except OSError:
            pass
    sys.exit(f"{names[0]} fehlt")


def function(library, name, result, *arguments):
    found = getattr(library, name)
    found.restype = result
    found.argtypes = arguments
    return found


webkit = load("libwebkit2gtk-4.1.so.0", "libwebkit2gtk-4.0.so.37")
gtk = load("libgtk-3.so.0")
gobject = load("libgobject-2.0.so.0")
glib = load("libglib-2.0.so.0")
pointer, text, number = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int

url = sys.stdin.readline().strip().encode()
icon = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../images/plugin@2x.png")

function(glib, "g_set_prgname", None, text)(b"thebus-opendeck")
if not function(gtk, "gtk_init_check", number, pointer, pointer)(None, None):
    sys.exit("Kein Bildschirm gefunden")

window = function(gtk, "gtk_window_new", pointer, number)(0)
function(gtk, "gtk_window_set_title", None, pointer, text)(window, "Fahrplan für The Bus".encode())
function(gtk, "gtk_window_set_default_size", None, pointer, number, number)(window, 760, 820)
function(gtk, "gtk_window_set_position", None, pointer, number)(window, 1)
function(gtk, "gtk_window_set_icon_from_file", number, pointer, text, pointer)(window, os.fsencode(icon), None)

view = function(webkit, "webkit_web_view_new", pointer)()
function(gtk, "gtk_container_add", None, pointer, pointer)(window, view)
function(webkit, "webkit_web_view_load_uri", None, pointer, text)(view, url)

close = CALLBACK(lambda _window, _data: gtk.gtk_main_quit())
function(gobject, "g_signal_connect_data", ctypes.c_ulong, pointer, text, CALLBACK, pointer, pointer, number)(
    window, b"destroy", close, None, None, 0
)
function(gtk, "gtk_widget_show_all", None, pointer)(window)
function(gtk, "gtk_window_present", None, pointer)(window)


def close_with_plugin():
    sys.stdin.read()
    os._exit(0)


threading.Thread(target=close_with_plugin, daemon=True).start()
print("offen", flush=True)
gtk.gtk_main()
