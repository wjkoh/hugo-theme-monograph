# {{ .Title }}

- **URL:** {{ .Permalink }}
{{- if not .Date.IsZero }}
- **Published:** {{ .Date.Format "2006-01-02" }}
{{- end }}
{{- with (.Params.author | default site.Params.author) }}
- **Author:** {{ . }}
{{- end }}
{{- with .Params.summary }}
- **Summary:** {{ . }}
{{- end }}
{{- with .Params.tags }}
- **Tags:** {{ delimit . ", " }}
{{- end }}

---

{{ .RawContent }}
