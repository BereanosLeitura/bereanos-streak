-- Caderno de Leitura passa a ser o do livro do ciclo atual (decisão de 29/11/2026).
update public.documentos_institucionais
set tipo = 'Para o livro do ciclo atual'
where id = 'caderno-leitura';
